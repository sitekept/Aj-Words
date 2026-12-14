// The page of the private usage dashboard (Claude artifact, « Data » type).
// The figures come from window.milaUsage (calcul.js: lib/usage-report.ts and
// lib/usage-dashboard.ts, types stripped), so they follow the rules of
// `npm run usage`. « Now » is the time of the last data refresh, never the
// reader's clock: the page shows what the command printed at that moment.

const U = window.milaUsage;

const FAMILLES = { amirnet: "AMIRNET", yael: "YAEL", perso: "Cours" };
const FORMATS = {
  flashcards: "Cartes mémo",
  test: "Réviser / Me tester",
  written: "Quiz écrit",
  choice: "Choix multiple",
  mixed: "Test mixte",
  "full-review": "Révision complète",
  exam: "Chrono examen",
  mock: "Examen blanc"
};
const LANGUES = { fr: "français", he: "hébreu" };
const NBSP = " ";

const nombre = (n) => Number(n).toLocaleString("fr-FR");
const pourcent = (n) => `${nombre(n)}${NBSP}%`;
const jourCourt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });
const jourLong = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const horodatage = new Intl.DateTimeFormat("fr-FR", { dateStyle: "full", timeStyle: "short" });

const reglages = (params) => ({
  periode: U.DASHBOARD_PERIODS.includes(Number(params.periode)) ? Number(params.periode) : 30,
  filtres: {
    locale: params.langue === "fr" || params.langue === "he" ? params.langue : "",
    family: params.famille in FAMILLES ? params.famille : ""
  },
  liste: typeof params.liste === "string" ? params.liste : ""
});

// One computation per (data, filters): the calcs below all read it.
let memo = null;
const vue = (evenements, etat, listes, params) => {
  const maj = etat[0] && etat[0].genere_le;
  if (!maj) {
    return null;
  }
  const r = reglages(params);
  const cle = [r.periode, r.filtres.locale, r.filtres.family, r.liste, maj].join("|");
  if (memo && memo.cle === cle && memo.evenements === evenements && memo.listes === listes) {
    return memo.valeur;
  }
  const maintenant = new Date(maj);
  const tout = U.dashboardView(evenements, maintenant, r.periode, r.filtres, listes);
  const titres = new Map(tout.lists.map((row) => [row.id, row.titre]));
  const detail = r.liste === "" ? null : U.listDetail(evenements, maintenant, r.periode, r.filtres, r.liste);
  const valeur = { r, tout, detail, titre: titres.get(r.liste) || r.liste };
  memo = { cle, evenements, listes, valeur };
  return valeur;
};

const arrondi = (share) => Math.round(share * 100);

window.milaPage = {
  chiffres(evenements, etat, listes, params) {
    const v = vue(evenements, etat, listes, params);
    if (!v) {
      return [];
    }
    const s = v.tout.summary;
    const top = v.tout.lists[0];
    return [
      {
        appareils: s.devices,
        nouveaux: s.newDevices,
        de_retour: s.returningDevices,
        exercices: s.exercises,
        part_terminee: arrondi(s.finishedShare),
        retour_1j: arrondi(s.returnedAfter.d1),
        retour_7j: arrondi(s.returnedAfter.d7),
        retour_30j: arrondi(s.returnedAfter.d30),
        intervalle_jours: v.tout.meanGapDays === null ? null : Math.round(v.tout.meanGapDays * 10) / 10,
        liste_top: top && top.exercices > 0 ? top.titre : "",
        liste_top_exercices: top ? top.exercices : 0
      }
    ];
  },
  parJour(evenements, etat, listes, params) {
    const v = vue(evenements, etat, listes, params);
    return v ? v.tout.summary.activeByDay.map((d) => ({ jour: d.day, appareils: d.devices })) : [];
  },
  parFormat(evenements, etat, listes, params) {
    const v = vue(evenements, etat, listes, params);
    const counts = v ? v.tout.summary.byFormat : {};
    return Object.keys(FORMATS).map((format) => ({
      format,
      libelle: FORMATS[format],
      exercices: counts[format] || 0
    }));
  },
  parListe(evenements, etat, listes, params) {
    const v = vue(evenements, etat, listes, params);
    return v
      ? v.tout.lists.map((row) => ({
          id: row.id,
          titre: row.titre,
          famille: FAMILLES[row.famille] || "—",
          genre: row.genre,
          exercices: row.exercices,
          appareils: row.appareils
        }))
      : [];
  },
  detailListe(evenements, etat, listes, params) {
    const v = vue(evenements, etat, listes, params);
    if (!v || !v.detail) {
      return [];
    }
    const lister = (rows, nom) =>
      rows.length === 0 ? "aucun exercice" : rows.map((row) => `${nom(row)}${NBSP}: ${nombre(row.exercices)}`).join(" · ");
    return [
      {
        id: v.r.liste,
        titre: v.titre,
        exercices: v.detail.exercices,
        appareils: v.detail.appareils,
        part_terminee: arrondi(v.detail.finishedShare),
        formats: lister(v.detail.formats, (row) => FORMATS[row.format] || row.format),
        langues: lister(v.detail.langues, (row) => LANGUES[row.langue] || row.langue)
      }
    ];
  },
  detailJours(evenements, etat, listes, params) {
    const v = vue(evenements, etat, listes, params);
    return v && v.detail ? v.detail.parJour : [];
  }
};

const ENTREES = ["evenements", "etat", "listes"];

dash.calc("chiffres", {
  inputs: ENTREES,
  title: "Chiffres clés",
  description: "Appareils, exercices, part terminée, retours et intervalle entre deux visites, sur la période et les filtres choisis. Mêmes règles que « npm run usage ».",
  fn: (evenements, etat, listes) => window.milaPage.chiffres(evenements, etat, listes, dash.params())
});
dash.calc("par_jour", {
  inputs: ENTREES,
  title: "Appareils actifs par jour",
  description: "Nombre d’appareils distincts actifs chaque jour (UTC) de la période.",
  fn: (evenements, etat, listes) => window.milaPage.parJour(evenements, etat, listes, dash.params())
});
dash.calc("par_format", {
  inputs: ENTREES,
  title: "Exercices par format",
  description: "Exercices lancés dans chaque format pendant la période.",
  fn: (evenements, etat, listes) => window.milaPage.parFormat(evenements, etat, listes, dash.params())
});
dash.calc("par_liste", {
  inputs: ENTREES,
  title: "Classement des listes",
  description: "Exercices lancés et appareils distincts pour chaque liste, zéros compris.",
  fn: (evenements, etat, listes) => window.milaPage.parListe(evenements, etat, listes, dash.params())
});
dash.calc("detail_liste", {
  inputs: ENTREES,
  title: "Détail de la liste choisie",
  description: "Exercices, appareils, part terminée, formats et langues de la liste choisie dans le classement.",
  fn: (evenements, etat, listes) => window.milaPage.detailListe(evenements, etat, listes, dash.params())
});
dash.calc("detail_jours", {
  inputs: ENTREES,
  title: "Liste choisie, jour par jour",
  description: "Exercices lancés chaque jour (UTC) sur la liste choisie.",
  fn: (evenements, etat, listes) => window.milaPage.detailJours(evenements, etat, listes, dash.params())
});

// --- Drawings ---------------------------------------------------------------

const ecrire = (el, source, fmt) => {
  el.classList.toggle("dash-skeleton", source.status === "loading");
  const row = source.status === "ok" ? source.data[0] : null;
  const value = row ? row[el.dataset.field] : null;
  if (value === null || value === undefined || value === "") {
    el.textContent = "—";
  } else if (fmt === "pct") {
    el.textContent = pourcent(value);
  } else if (fmt === "jours") {
    el.textContent = `${nombre(value)}${NBSP}j`;
  } else if (fmt === "n") {
    el.textContent = nombre(value);
  } else {
    el.textContent = String(value);
  }
};

dash.draw("chiffre", (el) => ecrire(el, dash.data("chiffres"), el.dataset.fmt));
dash.draw("detail", (el) => ecrire(el, dash.data("detail_liste"), el.dataset.fmt));

dash.draw("maj", (el) => {
  const etat = dash.data("etat");
  el.classList.toggle("dash-skeleton", etat.status === "loading");
  const maj = etat.status === "ok" && etat.data[0] ? new Date(etat.data[0].genere_le) : null;
  el.textContent = maj && !Number.isNaN(maj.getTime()) ? horodatage.format(maj) : "—";
});

dash.draw("fenetre", (el) => {
  const jours = dash.data("par_jour");
  if (jours.status !== "ok" || jours.data.length === 0) {
    el.textContent = "";
    return;
  }
  const debut = new Date(`${jours.data[0].jour}T00:00:00Z`);
  const fin = new Date(`${jours.data[jours.data.length - 1].jour}T00:00:00Z`);
  el.textContent = `du ${jourCourt.format(debut)} au ${jourCourt.format(fin)}`;
});

dash.draw("format", (el) => {
  const source = dash.data("par_format");
  const ligne = el.closest(".mu-bar-row");
  const format = ligne ? ligne.dataset.format : "";
  const rows = source.status === "ok" ? source.data : [];
  const row = rows.find((r) => r.format === format);
  const max = Math.max(1, ...rows.map((r) => r.exercices));
  el.textContent = row ? nombre(row.exercices) : "—";
  if (ligne) {
    const ordre = [...rows].sort((a, b) => b.exercices - a.exercices).findIndex((r) => r.format === format);
    ligne.style.order = String(ordre < 0 ? 0 : ordre);
    ligne.classList.toggle("mu-zero", !row || row.exercices === 0);
    ligne.querySelectorAll(".mu-bar-fill").forEach((fill) => {
      fill.style.width = `${row ? (row.exercices / max) * 100 : 0}%`;
      fill.style.background = dash.colors[0];
    });
  }
});

const message = (el, texte) => {
  const p = document.createElement("p");
  p.className = "mu-empty";
  p.textContent = texte;
  el.replaceChildren(p);
};

// A bar per day. `champ` is the column drawn, `unite` what a bar counts.
const barres = (el, source, champ, unite, vide) => {
  if (source.status === "loading") {
    el.replaceChildren();
    el.classList.add("dash-skeleton");
    return;
  }
  el.classList.remove("dash-skeleton");
  if (source.status === "error") {
    message(el, "Ce graphique n’a pas pu être chargé.");
    return;
  }
  if (source.status !== "ok") {
    message(el, "—");
    return;
  }
  const rows = source.data;
  const total = rows.reduce((sum, row) => sum + row[champ], 0);
  if (rows.length === 0 || total === 0) {
    message(el, vide);
    return;
  }

  const width = Math.max(240, el.clientWidth);
  const height = el.classList.contains("mu-chart-small") ? 150 : 200;
  const max = Math.max(1, ...rows.map((row) => row[champ]));
  const margin = { top: 10, right: 8, bottom: 24, left: 14 + String(max).length * 8 };
  const x = d3.scaleBand().domain(rows.map((row) => row.jour)).range([margin.left, width - margin.right]).paddingInner(rows.length > 40 ? 0.15 : 0.3);
  const y = d3.scaleLinear().domain([0, max]).range([height - margin.bottom, margin.top]);
  const ticksY = y.ticks(Math.min(4, max)).filter(Number.isInteger);

  const svg = d3.create("svg").attr("class", "mu-svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height).attr("role", "img")
    .attr("aria-label", `${unite} par jour, du ${jourCourt.format(new Date(`${rows[0].jour}T00:00:00Z`))} au ${jourCourt.format(new Date(`${rows[rows.length - 1].jour}T00:00:00Z`))} ; maximum ${nombre(max)}, total ${nombre(total)}.`);

  svg.append("g").selectAll("line").data(ticksY).join("line").attr("class", "mu-grid")
    .attr("x1", margin.left).attr("x2", width - margin.right).attr("y1", (d) => y(d)).attr("y2", (d) => y(d));
  svg.append("g").selectAll("text").data(ticksY).join("text").attr("class", "mu-tick")
    .attr("x", margin.left - 6).attr("y", (d) => y(d)).attr("dy", "0.32em").attr("text-anchor", "end").text((d) => nombre(d));

  // First and last day, plus as many in between as the width allows.
  const places = Math.max(2, Math.floor((width - margin.left - margin.right) / 64));
  const pas = Math.max(1, Math.ceil((rows.length - 1) / (places - 1)));
  const marques = rows.filter((_, i) => i % pas === 0 && rows.length - 1 - i >= pas).concat(rows.length > 1 ? [rows[rows.length - 1]] : []);
  svg.append("g").selectAll("text").data(marques).join("text").attr("class", "mu-tick")
    .attr("x", (d) => x(d.jour) + x.bandwidth() / 2).attr("y", height - 6)
    .attr("text-anchor", (d, i) => (i === 0 ? "start" : i === marques.length - 1 ? "end" : "middle"))
    .attr("dx", (d, i) => (i === 0 ? -x.bandwidth() / 2 : i === marques.length - 1 ? x.bandwidth() / 2 : 0))
    .text((d) => jourCourt.format(new Date(`${d.jour}T00:00:00Z`)));

  svg.append("line").attr("class", "mu-axis").attr("x1", margin.left).attr("x2", width - margin.right).attr("y1", y(0)).attr("y2", y(0));

  const bulle = document.createElement("div");
  bulle.className = "mu-tip";
  bulle.hidden = true;

  const montrer = (event, d) => {
    bulle.textContent = `${jourLong.format(new Date(`${d.jour}T00:00:00Z`))} — ${nombre(d[champ])} ${unite.toLowerCase()}`;
    bulle.hidden = false;
    const centre = x(d.jour) + x.bandwidth() / 2;
    const moitie = bulle.offsetWidth / 2;
    bulle.style.left = `${Math.min(Math.max(centre - moitie, 0), Math.max(0, width - bulle.offsetWidth))}px`;
    bulle.style.top = `${Math.max(0, y(d[champ]) - bulle.offsetHeight - 6)}px`;
  };

  svg.append("g").selectAll("rect").data(rows).join("rect").attr("class", "mu-bar")
    .attr("x", (d) => x(d.jour)).attr("width", x.bandwidth())
    .attr("y", (d) => y(d[champ])).attr("height", (d) => y(0) - y(d[champ]))
    .attr("rx", Math.min(3, x.bandwidth() / 2)).style("fill", dash.colors[0]);
  // A full-height, invisible target per day: a thin or empty bar is still reachable.
  svg.append("g").selectAll("rect").data(rows).join("rect").attr("class", "mu-hit")
    .attr("x", (d) => x(d.jour) - (x.step() - x.bandwidth()) / 2).attr("width", x.step())
    .attr("y", margin.top).attr("height", height - margin.top - margin.bottom)
    .on("pointerenter pointermove pointerdown", montrer)
    .on("pointerleave", () => { bulle.hidden = true; });

  el.replaceChildren(svg.node(), bulle);
};

dash.draw("jours", (el) => barres(el, dash.data("par_jour"), "appareils", "Appareils actifs", "Aucun appareil actif sur cette période avec ces filtres."));
dash.draw("detail-jours", (el) => barres(el, dash.data("detail_jours"), "exercices", "Exercices lancés", "Aucun exercice lancé sur cette liste pendant la période."));

const GENRES = { "examen blanc": "examen blanc", locale: "créée dans l’app" };

let aMontrer = "";

const choisir = (id) => {
  aMontrer = id;
  dash.setParams({ liste: id });
};

dash.draw("listes", (tbody) => {
  const source = dash.data("par_liste");
  const ligneSeule = (texte) => {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 4;
    td.className = "mu-empty";
    td.textContent = texte;
    tr.append(td);
    tbody.replaceChildren(tr);
  };
  if (source.status === "error") {
    ligneSeule("Le classement n’a pas pu être chargé.");
    return;
  }
  if (source.status !== "ok") {
    ligneSeule("—");
    return;
  }
  const choisie = reglages(dash.params()).liste;
  let rang = 0;
  tbody.replaceChildren(
    ...source.data.map((row) => {
      const tr = document.createElement("tr");
      tr.dataset.key = row.id;
      tr.classList.toggle("mu-zero", row.exercices === 0);
      tr.classList.toggle("mu-selected", row.id === choisie);

      const titre = document.createElement("td");
      const bouton = document.createElement("button");
      bouton.type = "button";
      bouton.className = "mu-row-button";
      bouton.setAttribute("aria-pressed", String(row.id === choisie));
      bouton.addEventListener("click", () => choisir(row.id === choisie ? "" : row.id));
      const numero = document.createElement("span");
      numero.className = "mu-rank";
      numero.setAttribute("aria-hidden", "true");
      numero.textContent = row.exercices > 0 ? String((rang += 1)) : "·";
      const nom = document.createElement("span");
      nom.className = "mu-list-name";
      nom.dir = "auto";
      nom.textContent = row.titre;
      bouton.append(numero, nom);
      if (GENRES[row.genre]) {
        const genre = document.createElement("span");
        genre.className = "mu-tag";
        genre.textContent = GENRES[row.genre];
        bouton.append(genre);
      }
      titre.append(bouton);

      const famille = document.createElement("td");
      famille.textContent = row.famille;
      const exercices = document.createElement("td");
      exercices.className = "mu-num";
      exercices.textContent = nombre(row.exercices);
      const appareils = document.createElement("td");
      appareils.className = "mu-num";
      appareils.textContent = nombre(row.appareils);
      tr.append(titre, famille, exercices, appareils);
      return tr;
    })
  );
});

// --- Controls and what is shown ---------------------------------------------

document.querySelectorAll("select[data-param]").forEach((select) => {
  select.addEventListener("change", () => {
    const nom = select.dataset.param;
    dash.setParams({ [nom]: nom === "periode" ? Number(select.value) : select.value });
  });
});
document.querySelectorAll("#detail-fermer").forEach((bouton) => {
  bouton.addEventListener("click", () => dash.setParams({ liste: "" }));
});

dash.onData(() => {
  const params = dash.params();
  const r = reglages(params);
  document.querySelectorAll("select[data-param]").forEach((select) => {
    if (document.activeElement === select) {
      return;
    }
    const nom = select.dataset.param;
    select.value = nom === "periode" ? String(r.periode) : nom === "langue" ? r.filtres.locale : r.filtres.family;
  });
  document.querySelectorAll("#detail").forEach((panel) => {
    panel.hidden = r.liste === "";
    if (aMontrer !== "" && aMontrer === r.liste) {
      aMontrer = "";
      requestAnimationFrame(() => panel.scrollIntoView({ block: "nearest", behavior: "smooth" }));
    }
  });
  const chiffres = dash.data("chiffres");
  const row = chiffres.status === "ok" ? chiffres.data[0] : null;
  document.querySelectorAll("#resume-top").forEach((el) => {
    el.hidden = !row || !row.liste_top;
  });
  document.querySelectorAll("#resume-vide").forEach((el) => {
    el.hidden = !row || Boolean(row.liste_top);
  });
});
