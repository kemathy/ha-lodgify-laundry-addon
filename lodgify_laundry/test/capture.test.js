import { describe, expect, it } from 'vitest';
import { clauses, fold, matchItem, parseMessage } from '../src/capture.js';

const items = [{ key: 'torchon', label: 'Torchon' }, { key: 'grande', label: 'Grande serviette' }, { key: 'petite', label: 'Petite serviette' }];
const services = [{ id: 'm18', label: 'Machine 18 kg' }, { id: 'm23', label: 'Machine 23 kg' }];
const read = (who, text) => parseMessage(text, who, { items, services })
  .map((p) => (p.kind === 'task' ? `${p.type} | ${p.title}` : p.kind === 'stock' ? `stock ${p.key}=${p.count}` : p.kind === 'washes' ? `lessives ${p.lines.map((l) => `${l.qty}x${l.id}`).join('+')}` : `${p.kind}${p.when ? ` ${p.when}` : ''}`));

describe('lecture d’un message', () => {
  it.each([
    ['menage', 'C’est fini ! Il reste 2 capsules de café et l’ampoule de la salle de bain est grillée.', ['cleaned', 'achat | Racheter : capsules de café', 'reparation | Réparer : ampoule de la salle de bain']],
    ['menage', 'Ménage terminé. Rien de cassé. Plus de papier toilette, plus que 3 torchons', ['cleaned', 'achat | Racheter : papier toilette', 'stock torchon=3']],
    ['menage', 'La balnéo ne marche pas, et il manque des éponges. Bonne journée', ['reparation | Réparer : balnéo', 'achat | Racheter : éponges']],
    ['menage', 'Tâche finie ✅ tout est ok 👍 le drap est taché', ['cleaned', 'reparation | Réparer : drap']],
    ['menage', 'J’ai cassé un verre, désolée', ['reparation | J’ai cassé un verre']],
    ['menage', 'Il y a une fuite sous l’évier', ['reparation | Il y a une fuite sous l’évier']],
    ['laverie', 'Bonjour, linge récupéré ce matin. Merci', ['picked']],
    ['laverie', 'Linge déposé hier, 1 machine de 18 et 2 de 23 kg', ['returned -1', 'lessives 1xm18+2xm23']],
    ['moi', 'Il faut racheter du sel pour l’adoucisseur', ['achat | Racheter : sel pour l’adoucisseur']],
  ])('%s : %s', (who, text, expected) => expect(read(who, text)).toEqual(expected));

  it.each([
    ['menage', 'Pas encore fini, il reste 2 lits à faire'], ['menage', 'Je finis dans 10 minutes'], ['menage', 'Aucune casse, pas de fuite'],
    ['menage', 'Les voyageurs sont partis à 11h, je commence'], ['laverie', 'Je passe récupérer le linge lundi'], ['laverie', 'Le linge sera livré demain'],
    ['laverie', 'Je n’ai pas récupéré le linge'], ['moi', 'Bonne année à tous'], ['menage', ''],
  ])('ne propose rien : %s : %s', (who, text) => expect(read(who, text)).toEqual([]));

  it('les passages reconnus correspondent au texte d’origine', () => {
    const text = 'Coucou 👋🏽 l’évier est bouché';
    const [p] = parseMessage(text, 'menage');
    expect(text.slice(p.from, p.to)).toBe('l’évier est bouché');
    expect(fold(text)).toHaveLength(text.length);
  });

  it('ne coupe « et » qu’entre deux signalements', () => {
    expect(clauses('draps et serviettes propres').map((c) => c.raw)).toEqual(['draps et serviettes propres']);
  });

  it('reconnaît l’article le plus précis', () => {
    expect(matchItem('grandes serviettes', items).key).toBe('grande');
    expect(matchItem('serviettes', items)).toBeNull();
  });

  it('un message long reste rapide à lire', () => {
    const t = Date.now();
    parseMessage('il reste plus que et est '.repeat(120), 'menage', { items, services });
    expect(Date.now() - t).toBeLessThan(1000);
  });
});
