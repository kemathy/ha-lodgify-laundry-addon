// Saisie rapide : repère dans un message reçu (SMS, vocal, appel) ce qui peut devenir une
// action. Reconnaissance par mots-clés, sans service externe. Ce module propose seulement :
// rien n'est enregistré sans validation.

const NUM = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10 };
const N = '(\\d{1,3}|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix)';
const toNum = (v) => NUM[v] ?? Number.parseInt(v, 10);

/** Minuscules sans accents, longueur conservée : les positions restent celles du texte d'origine. */
export function fold(text) {
  return [...String(text)].map((c) => {
    const base = c.toLowerCase().normalize('NFD')[0] ?? c;
    const x = base === '’' || base === '‘' ? "'" : base === 'œ' ? 'o' : /\s/.test(base) ? ' ' : base;
    return x.length === c.length ? x : c;
  }).join('');
}

const BROKEN = /\b(casse(?:e|s|es)?|grille(?:e|s|es)?|en panne|hs|fuit|fuites?|bouche(?:e|s|es)?|abime(?:e|s|es)?|dechire(?:e|s|es)?|tache(?:e|s|es)?|coince(?:e|s|es)?|bloque(?:e|s|es)?|ne (?:marche|marchent|fonctionne|fonctionnent|ferme|ferment|s'ouvre|s'allume|chauffe) (?:plus|pas)|(?:marche|fonctionne|ferme|chauffe) (?:plus|pas))\b/;
const NEG = /\b(rien|aucune?|pas de|pas d'|sans|jamais)\b/;
const LEFT = new RegExp(`\\b(?:reste|restent|plus que)\\s+(?:plus\\s+)?(?:que\\s+|qu'|seulement\\s+)?${N}\\s+(.+)`);
const NONE = /\b(?:(?:n'y a|y a|reste|a|ai|avons)\s+plus|plus)\s+(?:de|d'|du|aucune?)\s*(?!\d)(.+)/;
const LACK = new RegExp(`\\b(?:manque|manquent|besoin|racheter|reprendre|a court|prevoir)\\s+(?:de\\s+la\\s+|de\\s+l'|des\\s+|du\\s+|de\\s+|d'|les\\s+|le\\s+|la\\s+|l')?(?:${N}\\s+)?(.+)`);
const DONE = /\b(fini(?:e|s)?|termine(?:e|s)?|c'est fait|c'est propre|tout est pret|tout est propre|menage fait)\b/;
const NOT_DONE = /\b(pas|presque|bientot|quand)\b[^.]{0,14}\b(fini|termine|fait)|\b(?:je|on) fini[st]\b|\bdans \d/;
const PICKED = /\b(recupere(?:e|s|es)?|enleve(?:e|s|es)?|ramasse(?:e|s|es)?|collecte(?:e|s|es)?|pris le linge|embarque(?:e|s)?)\b/;
const RETURNED = /\b(depose(?:e|s|es)?|livre(?:e|s|es)?|rapporte(?:e|s|es)?|ramene(?:e|s|es)?|rendu(?:e|s|es)?|remis(?:e|es)?)\b/;
const FUTURE = /\b(demain|apres-demain|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|va|vais|vont|passerai|passera|sera|serai|semaine prochaine)\b/;
const WASH = new RegExp(`${N}\\s*(?:machines?|lessives?)\\s*(?:de\\s*|a\\s*)?(\\d{1,3})\\s*(?:kg|kilos?)?`, 'g');
const WASH_MORE = new RegExp(`(?:et|\\+|puis)\\s*${N}\\s*(?:de|a)\\s*(\\d{1,3})\\s*(?:kg|kilos?)?`, 'g');
const NOT_ITEM = /\b(a faire|a laver|a finir|minutes?|heures?|jours?|temps|probleme|souci|lits?)\b/;

const trigger = (c) => BROKEN.test(c) || LEFT.test(c) || NONE.test(c) || LACK.test(c) || DONE.test(c) || PICKED.test(c) || RETURNED.test(c);

/** Morceaux de message : phrases, virgules, et « et » quand il relie deux signalements. */
export function clauses(text) {
  const n = fold(text);
  const out = [];
  const push = (from, to) => {
    let a = from;
    let b = to;
    while (a < b && /[\s,;:.!?-]/.test(n[a])) a += 1;
    while (b > a && /[\s,;:.!?-]/.test(n[b - 1])) b -= 1;
    if (b > a) out.push([a, b]);
  };
  const splitAnd = (from, to) => {
    const m = [...n.slice(from, to).matchAll(/\s(?:et|mais|par contre)\s/g)]
      .find((x) => trigger(n.slice(from, from + x.index)) && trigger(n.slice(from + x.index + x[0].length, to)));
    if (!m) { push(from, to); return; }
    push(from, from + m.index);
    splitAnd(from + m.index + m[0].length, to);
  };
  let start = 0;
  for (const m of n.matchAll(/[.!?;\n]+|,\s|\p{Extended_Pictographic}[\u{FE0F}\u{200D}\p{Emoji_Modifier}]*/gu)) {
    // Pas de coupure dans un nombre (« 2,5 ») ; une virgule suivie d'une espace sépare
    splitAnd(start, m.index);
    start = m.index + m[0].length;
  }
  splitAnd(start, n.length);
  return out.map(([a, b]) => ({ from: a, to: b, raw: text.slice(a, b), n: n.slice(a, b) }));
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const ARTICLE = /^(?:il y a\s+|y a\s+|et\s+|mais\s+|attention\s+|aussi\s+)*(?:l'|le\s+|la\s+|les\s+|un\s+|une\s+|des\s+|du\s+|de la\s+|de l'|d')?/;
const PRONOUN = /^(?:j'|je |on |ils? |elles? |nous |vous |c'|ca |voyageurs|quelqu)/;

/** « l'ampoule de la salle de bain est grillée » → « ampoule de la salle de bain ». */
function subject(c, at) {
  const before = c.n.slice(0, at).replace(/\s(?:est|sont|a ete|ont ete|semble|a l'air|etait|a|completement|toute?|encore|n'est|deja|\s)*\s*$/, '');
  const lead = before.match(ARTICLE)[0].length;
  const s = c.raw.slice(lead, before.length).trim();
  return s.length > 2 && !PRONOUN.test(before.slice(lead)) && !PRONOUN.test(before) ? s : '';
}

const words = (s) => fold(s).split(/[^a-z0-9]+/).filter((w) => w.length > 2).map((w) => w.replace(/s$/, ''));

/** Article de linge cité : tous les mots de son nom sont dans le texte. Le plus précis gagne. */
export function matchItem(phrase, items) {
  const has = new Set(words(phrase));
  return items.map((i) => ({ i, w: words(i.label) })).filter(({ w }) => w.length && w.every((x) => has.has(x)))
    .sort((a, b) => b.w.length - a.w.length)[0]?.i ?? null;
}

const clean = (c, m) => c.raw.slice(c.raw.length - m.at(-1).length)
  .replace(/\s+(?:au placard|dans (?:le|l|la|les)\b.*|s'il te pla.t|svp|stp|merci|en stock)\s*$/i, '')
  .replace(/^(?:de la |de l['’]|des |du |de |d['’]|les |le |la |l['’])/i, '').trim();

/**
 * Propositions d'actions pour un message.
 * @param who 'menage' | 'laverie' | 'moi'
 * @param ctx { items: articles de linge, services: prestations de la blanchisserie }
 * @returns [{ kind, from, to, ... }] ; from/to : passage reconnu dans le texte
 */
export function parseMessage(text, who, { items = [], services = [] } = {}) {
  const out = [];
  const once = (kind) => !out.some((x) => x.kind === kind);
  for (const c of clauses(String(text))) {
    const at = { from: c.from, to: c.to };
    const when = /\bavant-hier\b/.test(c.n) ? -2 : /\bhier\b/.test(c.n) ? -1 : 0;
    const aboutLinen = /\b(linge|draps?|sacs?|lot)\b/.test(c.n);
    const laundry = who === 'laverie' || (who === 'moi' && /\b(laverie|blanchisserie)\b/.test(c.n)) || (who !== 'laverie' && aboutLinen && /\b(laverie|blanchisserie)\b/.test(c.n));
    const washes = laundry || who === 'moi' ? [...c.n.matchAll(WASH)] : [];
    // « 1 machine de 18 et 2 de 23 »
    if (washes.length) washes.push(...c.n.slice(washes.at(-1).index + washes.at(-1)[0].length).matchAll(WASH_MORE));
    if (washes.length) {
      const lines = washes.map((m) => ({ qty: toNum(m[1]), kg: m[2] }))
        .map(({ qty, kg }) => ({ qty, service: services.find((s) => new RegExp(`(^|\\D)${kg}(\\D|$)`).test(s.label)) }))
        .filter((l) => l.service && l.qty > 0);
      if (lines.length) { out.push({ kind: 'washes', lines: lines.map((l) => ({ id: l.service.id, qty: l.qty })), ...at }); continue; }
    }
    if (laundry && !FUTURE.test(c.n) && !/\b(pas|jamais)\b/.test(c.n)) {
      if (PICKED.test(c.n) && once('picked')) { out.push({ kind: 'picked', when, ...at }); continue; }
      if (RETURNED.test(c.n) && once('returned')) { out.push({ kind: 'returned', when, ...at }); continue; }
    }
    const left = c.n.match(LEFT);
    const none = left ? null : c.n.match(NONE);
    const lack = left || none ? null : c.n.match(LACK);
    const m = left ?? none ?? lack;
    if (m && !NOT_ITEM.test(m.at(-1)) && !/\b(rien|ne manque pas)\b/.test(c.n)) {
      const phrase = clean(c, m);
      const item = matchItem(phrase, items);
      if (left && item) out.push({ kind: 'stock', key: item.key, count: toNum(left[1]), ...at });
      else if (phrase) out.push({ kind: 'task', type: 'achat', title: `Racheter : ${phrase}`, note: left ? `Il en reste ${toNum(left[1])}.` : '', ...at });
      continue;
    }
    const b = c.n.match(BROKEN);
    // « tâche » (à faire) n'est pas une tache
    if (b && !(b[0].startsWith('tache') && /t[âÂ]che/i.test(c.raw)) && !NEG.test(c.n.slice(0, b.index))) {
      const s = subject(c, b.index);
      out.push({ kind: 'task', type: 'reparation', title: s ? `Réparer : ${s}` : cap(c.raw), note: '', ...at });
      continue;
    }
    if (who !== 'laverie' && DONE.test(c.n) && !NOT_DONE.test(c.n) && !FUTURE.test(c.n) && (who === 'menage' || /\bmenage\b/.test(c.n)) && once('cleaned')) out.push({ kind: 'cleaned', when, ...at });
  }
  return out;
}
