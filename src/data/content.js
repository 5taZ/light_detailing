export const SERVICES = [
  {
    id: 'lights',
    title: 'Фары',
    // Car-space anchor on front passenger headlight (top-down view, nose = +Z, right screen = -X)
    anchor: [-0.82, 0.72, 1.98],
    items: [
      { name: 'Полировка', mobileName: 'Полировка', price: '50' },
      { name: 'Восстановление с бронеплёнкой', mobileName: 'С бронеплёнкой', price: '400' },
    ],
  },
  {
    id: 'body',
    title: 'Кузов',
    anchor: [-0.46, 0.94, 1.15],
    items: [
      { name: 'Полировка', mobileName: 'Полировка', price: '400' },
      { name: 'Воск или керамика', mobileName: 'Воск или керамика', price: '400' },
    ],
  },
  {
    id: 'glass',
    title: 'Стёкла',
    anchor: [-0.42, 1.16, 0.42],
    items: [
      { name: 'Антидождь', mobileName: 'Антидождь', price: '100' },
      { name: 'Тонировка задних стёкол', mobileName: 'Тонировка', price: '400' },
    ],
  },
  {
    id: 'interior',
    title: 'Салон',
    anchor: [-0.74, 1.05, -0.35],
    items: [
      { name: 'Химчистка кожи', mobileName: 'Химчистка кожи', price: '650' },
      { name: 'Химчистка с разбором', mobileName: 'Химчистка с разбором', price: '1 000' },
    ],
  },
  {
    id: 'silence',
    title: 'Тишина',
    anchor: [-0.86, 0.86, -0.82],
    items: [
      { name: 'Шумоизоляция Comfort Matt и STP', mobileName: 'Шумоизоляция', price: '1 000' },
    ],
  },
  {
    id: 'color',
    title: 'Цвет',
    anchor: [-0.74, 0.92, -1.78],
    items: [
      { name: 'Реклама на кузове', mobileName: 'Реклама на кузове', price: '100' },
      { name: 'Полная оклейка винилом', mobileName: 'Полная оклейка винилом', price: '700' },
    ],
  },
];

export const CARS = {
  mustang: {
    id: 'mustang',
    label: 'Mustang',
    fullName: 'Ford Mustang',
    multiplier: 1.0,
    yawOffset: 0,
  },
  equinox: {
    id: 'equinox',
    label: 'Equinox',
    fullName: 'Chevrolet Equinox',
    multiplier: 1.15,
    yawOffset: 0.14,
  },
  bmw3: {
    id: 'bmw3',
    label: 'BMW 3',
    fullName: 'BMW 3 Series',
    multiplier: 1.0,
    yawOffset: -0.12,
  },
};

export const PPF_PACKAGES = [
  {
    id: 'minimal',
    name: 'Минимальный',
    basePrice: 550,
    description:
      'Фары и противотуманки, стойки и полоса над лобовым стеклом, края дверей, места под ручками.',
    mobileDescription:
      'Фары, стойки, полоса над лобовым, края дверей и зоны под ручками. На машине плёнка прозрачная.',
    zones: { minimal: 1, standard: 0, standardPlus: 0, max: 0, full: 0, lights: 1 },
  },
  {
    id: 'standard',
    name: 'Стандарт',
    basePrice: 1500,
    description: 'Всё из «Минимального», капот целиком и часть крыльев.',
    mobileDescription:
      'Всё из «Минимального», капот целиком и часть крыльев. На машине плёнка прозрачная.',
    zones: { minimal: 1, standard: 1, standardPlus: 0, max: 0, full: 0, lights: 1 },
  },
  {
    id: 'standardPlus',
    name: 'Стандарт плюс',
    basePrice: 2000,
    description: 'Всё из «Стандарта» и передние крылья целиком.',
    mobileDescription:
      'Всё из «Стандарта» и передние крылья целиком. На машине плёнка прозрачная.',
    zones: { minimal: 1, standard: 1, standardPlus: 1, max: 0, full: 0, lights: 1 },
  },
  {
    id: 'max',
    name: 'Максимальный',
    basePrice: 3000,
    description:
      'Капот, крылья, передний бампер, зеркала, фары, стойки, края дверей и места под ручками.',
    mobileDescription:
      'Капот, крылья, бампер, зеркала, фары, стойки, края дверей. На машине плёнка прозрачная.',
    zones: { minimal: 1, standard: 1, standardPlus: 1, max: 1, full: 0, lights: 1 },
  },
  {
    id: 'full',
    name: 'Полный',
    basePrice: 9000,
    description: 'Весь кузов.',
    mobileDescription:
      'Весь кузов полностью, полиуретан Spectroll Premium 210 мкм. На машине плёнка прозрачная.',
    zones: { minimal: 1, standard: 1, standardPlus: 1, max: 1, full: 1, lights: 1 },
  },
];

export const YANDEX_ORG_URL = 'https://yandex.by/maps/org/layt_deteyling/82258425225/reviews/';

export const YANDEX_REVIEWS = [
  {
    author: 'Дарья Дятко',
    date: 'Яндекс Карты, 16 сентября',
    quote:
      '«Результат превзошел все ожидания: цвет глубокий, нигде нет пузырей, все стыки идеальные, даже в труднодоступных местах. Машина выглядит дороже, чем есть.»',
  },
  {
    author: 'Екатерина Маркова',
    date: 'Яндекс Карты, 17 августа',
    quote:
      '«Здесь работают профессионалы, которые делают свою работу качественно, ответственно и с душой. Оклейкой своей новой машины довольна на 100%.»',
  },
  {
    author: 'Marina Safonova',
    date: 'Яндекс Карты, 13 ноября',
    quote:
      '«Оклеивала свой Belgee X80 в студии Light Detailing: это шик, блеск, красота! Оклейка выполнена идеально, ни одного замечания, сервис на высшем уровне.»',
  },
  {
    author: 'Vlad',
    date: 'Яндекс Карты, 6 ноября',
    quote:
      '«Обращался за химчисткой салона, полировкой кузова и оклейкой бронеплёнкой. Всё сделали качественно, аккуратно и в кратчайшие сроки. Однозначно рекомендую!»',
  },
  {
    author: 'hrust7977',
    date: 'Яндекс Карты, 15 апреля',
    quote:
      '«Обращаюсь в Light Detailing уже не первый раз и каждый раз всё на высшем уровне. Работают чётко, качественно и с вниманием к деталям.»',
  },
];

export function formatBYN(value) {
  const rounded = Math.round(value / 50) * 50;
  return rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}
