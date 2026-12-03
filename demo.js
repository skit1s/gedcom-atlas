(() => {
  'use strict';
  // An optional, fictional fixture. It is never mixed into an imported tree.
  window.AtlasDemo = function () {
    const data = [
      '0 HEAD','1 GEDC','2 VERS 7.0',
      '0 @VERA@ INDI','1 NAME Вера /Лесная/','1 NAME Вера /Северова/','2 TYPE BIRTH','1 SEX F',
      '1 OBJE @M1@','2 TITL Вера Лесная в переплётной мастерской','2 CROP','3 TOP 55','3 LEFT 345','3 HEIGHT 265','3 WIDTH 274',
      '1 BIRT','2 DATE 14 MAY 1909','2 PLAC Псков','3 MAP','4 LATI N57.82','4 LONG E28.33','2 SOUR @S1@',
      '1 RESI','2 DATE 1938','2 PLAC проспект 25 Октября, Ленинград','2 SOUR @S2@','3 PAGE Лист 1, оборот',
      '3 DATA','4 TEXT Живу в Ленинграде, на проспекте 25 Октября. До переплётной мастерской хожу пешком.','2 OBJE @M1@',
      '1 OCCU Переплётчица','2 DATE 1938','2 PLAC Ленинград, проспект 25 Октября, 18','2 ADDR Ленинград, проспект 25 Октября, 18',
      '2 NOTE В мастерской сшивала тетради и восстанавливала переплёты.','2 SOUR @S2@','3 PAGE Лист 2',
      '3 DATA','4 TEXT Нашу мастерскую ищи в доме восемнадцать на проспекте 25 Октября.',
      '1 NOTE В учебном примере Вера ведёт записную книжку и переплетает книги.',
      '1 FAMC @A@','2 PEDI BIRTH','1 FAMS @B@','1 SOUR @S1@',
      '0 @PAVEL@ INDI','1 NAME Павел /Северов/','1 SEX M','1 BIRT','2 DATE ABT 1882','2 PLAC Тверь','3 MAP','4 LATI N56.86','4 LONG E35.91','1 FAMS @A@',
      '0 @MARIA@ INDI','1 NAME Мария /Северова/','1 SEX F','1 BIRT','2 DATE 1887','1 RESI','2 PLAC Псков','1 FAMS @A@',
      '0 @LEV@ INDI','1 NAME Лев /Лесной/','1 SEX M','1 BIRT','2 DATE 1905','2 PLAC Кронштадт','3 MAP','4 LATI N59.99','4 LONG E29.78','1 FAMS @B@',
      '0 @ELENA@ INDI','1 NAME Елена /Лесная/','1 SEX F','1 BIRT','2 DATE 1935','2 PLAC Ленинград','1 FAMC @B@','2 PEDI BIRTH',
      '0 @MIKHAIL@ INDI','1 NAME Михаил /Лесной/','1 SEX M','1 BIRT','2 DATE 1941','1 FAMC @B@','2 PEDI FOSTER',
      '0 @A@ FAM','1 HUSB @PAVEL@','1 WIFE @MARIA@','1 CHIL @VERA@',
      '0 @B@ FAM','1 HUSB @LEV@','1 WIFE @VERA@','1 CHIL @ELENA@','1 CHIL @MIKHAIL@',
      '1 MARR','2 DATE 1933','2 PLAC Псков','2 SOUR @S3@','3 PAGE Лист 4','3 DATA','4 TEXT Вера Северова и Лев Лесной вступили в брак в Пскове в 1933 году.',
      '0 @S1@ SOUR','1 TITL Семейная тетрадь Северовых','1 NOTE Вымышленный источник. На первой странице записана дата рождения Веры.',
      '0 @S2@ SOUR','1 TITL Письмо Веры из Ленинграда','1 NOTE Учебный пример письма 1938 года с названием проспекта.',
      '0 @S3@ SOUR','1 TITL Запись о браке Веры и Льва','1 NOTE Вымышленная выписка за 1933 год.',
      '0 @M1@ OBJE','1 FILE example-bindery.webp','2 FORM image/webp','3 MEDI PHOTO','2 TITL Вера в переплётной мастерской · иллюстрация','0 TRLR'
    ];
    const hist=window.AtlasHistoricalStreet;
    const registry=hist?[{
      precision:'street',historical_name:hist.label.ru+', '+hist.city.ru,historical_year:hist.year,
      street_anchor:{lat:hist.lat,lon:hist.lon},source_locator:hist.sourceLabel.ru,source_url:hist.sourceUrl,
      matched_event_places:[{person_id:'@VERA@',tag:'RESI',place_as_written:hist.label.ru+', '+hist.city.ru,date_as_written:String(hist.year)}]
    }]:[];
    const model = window.AtlasGED.parse(data.join('\n'),{registry});
    const image=model.media.find(item=>item.path==='example-bindery.webp');
    if(image)image.url='./assets/example-bindery.webp';
    const event=model.persons[0].events.find(e=>e.type==='RESI');
    if(hist&&event.precision==='street')event.streetDemo=true;
    for(const p of model.persons) for(const e of p.events) if(Number.isFinite(e.lat)&&!e.streetDemo)e.precision='locality';
    return model;
  };
})();
