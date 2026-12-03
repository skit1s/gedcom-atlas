// Demonstration record. The historical name, modern reference points, and
// illustrative family event have separate provenance. See CARTOGRAPHY.md.
window.AtlasHistoricalStreet = {
  label: { ru: "проспект 25 Октября", en: "Prospekt 25 Oktyabrya" },
  city: { ru: "Ленинград", en: "Leningrad" },
  modernLabel: { ru: "Невский проспект", en: "Nevsky Prospekt" },
  modernCity: { ru: "Санкт-Петербург", en: "Saint Petersburg" },
  year: 1938,
  precision: "street",
  lat: 59.93325,
  lon: 30.34339,
  geometry: [
    [30.32638, 59.93529],
    [30.34339, 59.93325]
  ],
  landmarks: [
    {
      label: { ru: "Канал Грибоедова", en: "Griboyedov Canal" },
      lat: 59.93529,
      lon: 30.32638,
      sourceUrl: "https://mostotrest-spb.krti.gov.spb.ru/bridges/kazanskij"
    },
    {
      label: { ru: "Фонтанка", en: "Fontanka River" },
      lat: 59.93325,
      lon: 30.34339,
      sourceUrl: "https://mostotrest-spb.krti.gov.spb.ru/bridges/anichkov"
    }
  ],
  sourceLabel: {
    ru: "Решение Ленгорисполкома от 13 января 1944 года",
    en: "Leningrad City Executive Committee decision, 13 January 1944"
  },
  sourceUrl: "https://docs.historyrussia.org/ru/nodes/311541-o-vosstanovlenii-prezhnih-naimenovaniy-nekotoryh-ulits-prospektov-naberezhnyh-i-ploschadey-goroda-leningrada-reshenie-ispolnitelnogo-komiteta-leningradskogo-gorodskogo-soveta-deputatov-trudyaschihsya-ot-13-yanvarya-1944-goda",
  positionNote: {
    ru: "Линия схематично соединяет два моста. Метка у Аничкова моста служит ориентиром для проспекта. Место события известно до улицы.",
    en: "The line joins two bridge crossings schematically. The pin at Anichkov Bridge locates the avenue. The event is known to street level."
  }
};
