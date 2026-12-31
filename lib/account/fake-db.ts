// A database in memory for the tests of the account: one student, the
// transaction, the server's clock, and the one rule the sync relies on
// (nothing can be written without a profile). Never imported by the app.

import type { DayDoc, DeviceDoc, ProfileDoc, ReportDoc } from "./model.ts";
import type { AccountDb, ProgressRow, Subcollection } from "./sync.ts";

export const UID = "uid-anna";

const failure = (code: string) => Object.assign(new Error(code), { code });

export class FakeDb implements AccountDb {
  profiles = new Map<string, ProfileDoc>();
  progress = new Map<string, ProgressRow>();
  days = new Map<string, DayDoc>();
  devices = new Map<string, DeviceDoc>();
  reports = new Map<string, ReportDoc>();
  /** Server time: moves on by 1 ms with each write. */
  clock = Date.UTC(2026, 11, 31, 12);
  refuse = new Set<string>();
  beforeCommit: () => void = () => undefined;
  beforeRead: () => void = () => undefined;
  listWrites = 0;
  profileWrites = 0;
  rowsRead = 0;
  maxConcurrent = 0;
  failed = false;

  private concurrent = 0;
  private operations = 0;
  private cut = 0;
  private cutError: { code: string } = { code: "unknown" };
  private cutAfter = false;

  /** The n-th operation from now fails; `applied`: it did reach the server. 0: none. */
  failAt(operation: number, error: { code: string } = { code: "unknown" }, applied = false) {
    this.operations = 0;
    this.failed = false;
    this.cut = operation;
    this.cutError = error;
    this.cutAfter = applied;
  }

  text(listId: string): string {
    return String(this.progress.get(listId)?.cards ?? "");
  }

  put(listId: string, cards: string) {
    this.clock += 1;
    this.progress.set(listId, { listId, cards, updatedAt: this.clock });
  }

  private async operation<T>(action: () => T): Promise<T> {
    this.concurrent += 1;
    this.maxConcurrent = Math.max(this.maxConcurrent, this.concurrent);
    try {
      await new Promise((resolve) => setImmediate(resolve));
      this.operations += 1;
      const cut = this.operations === this.cut;
      if (cut) {
        this.failed = true;
        if (!this.cutAfter) {
          throw failure(this.cutError.code);
        }
      }
      const result = action();
      if (cut) {
        throw failure(this.cutError.code);
      }
      return result;
    } finally {
      this.concurrent -= 1;
    }
  }

  private mustHaveProfile(uid: string) {
    if (!this.profiles.has(uid)) {
      throw failure("permission-denied");
    }
  }

  readProfile(uid: string) {
    return this.operation(() => this.profiles.get(uid) ?? null);
  }

  openProfile(uid: string, profile: ProfileDoc) {
    return this.operation(() => {
      const existing = this.profiles.get(uid);
      this.profiles.set(
        uid,
        existing
          ? { ...existing, firstName: profile.firstName, locale: profile.locale, lastSeenAt: profile.lastSeenAt }
          : profile
      );
    });
  }

  updateProfile(uid: string, patch: Partial<ProfileDoc>) {
    return this.operation(() => {
      this.mustHaveProfile(uid);
      this.profileWrites += 1;
      this.profiles.set(uid, { ...(this.profiles.get(uid) as ProfileDoc), ...patch });
    });
  }

  readProgress(_uid: string, since: number | null) {
    return this.operation(() => {
      this.beforeRead();
      const rows = [...this.progress.values()].filter((row) => since === null || row.updatedAt > since);
      this.rowsRead += rows.length;
      return rows;
    });
  }

  updateProgress(uid: string, listId: string, update: (stored: unknown) => string | null) {
    return this.operation(() => {
      for (;;) {
        const read = this.progress.get(listId);
        const next = update(read ? read.cards : null);
        this.beforeCommit();
        if (this.progress.get(listId) !== read) {
          continue;
        }
        if (next !== null) {
          this.mustHaveProfile(uid);
          if (this.refuse.has(listId)) {
            throw failure("permission-denied");
          }
          this.listWrites += 1;
          this.put(listId, next);
        }
        return;
      }
    });
  }

  writeDay(uid: string, dayId: string, day: DayDoc) {
    return this.operation(() => {
      this.mustHaveProfile(uid);
      this.days.set(dayId, structuredClone(day));
    });
  }

  writeDevice(uid: string, deviceId: string, device: DeviceDoc) {
    return this.operation(() => {
      this.mustHaveProfile(uid);
      this.devices.set(deviceId, device);
    });
  }

  deleteDevice(_uid: string, deviceId: string) {
    return this.operation(() => {
      this.devices.delete(deviceId);
    });
  }

  writeReport(uid: string, reportId: string, report: ReportDoc) {
    return this.operation(() => {
      this.mustHaveProfile(uid);
      this.reports.set(reportId, report);
    });
  }

  clear(_uid: string, name: Subcollection) {
    return this.operation(() => this[name].clear());
  }

  deleteProfile(uid: string) {
    return this.operation(() => {
      this.profiles.delete(uid);
    });
  }
}
