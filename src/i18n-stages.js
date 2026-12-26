(function (root) {
  'use strict';

  // Text of the stages and searchable objects (props.js, sites.js, camp.js, curios.js, office.js).
  // Story lines come from Storyline's briefs as written; the short rule lines around them are glue.
  var NS = (root.AshBogiron = root.AshBogiron || {});
  var I18n = NS.I18n || (typeof require === 'function' ? require('./i18n.js') : null);

  var EN = {
    'prop.subtitle': 'Press a number or tap a card. Reading is free. No turn passes until you choose.',

    // Weighing House, floor 8
    'prop.scale.title': 'THE WEIGHING HOUSE',
    'prop.scale.story': 'Someone has nailed a horseshoe under the pan. That is one horseshoe of debt per digger, per day, for thirty years.',
    'prop.scale.warn': 'Lift it and the scale tips: the outer boards flood in {rim} turns, the rest in {middle}, and {count} Drowned Ones come up.',
    'prop.scale.take': 'Lift the {gear} out of the pan',
    'prop.scale.leave': 'Leave it in the pan',
    'log.scale_here': 'The crown\'s ore scale stands on stilts over the pits. Something lies in the pan.',
    'log.scale_take': 'You lift the {gear} out of the pan: {summary}',
    'log.scale_tips': 'The scale tips and the floor drops. What you take from the bog is a loan.',
    'log.scale_flood': 'Water comes up through the outer boards. The Drowned Ones come with it.',
    'log.scale_flood_all': 'The last boards go under.',
    'canvas.scale_tips': 'THE SCALE TIPS!'
  };

  var KO = {
    'prop.subtitle': '숫자 키나 카드를 눌러라. 읽는 것은 공짜고, 고르기 전에는 턴이 지나지 않는다.',

    'prop.scale.title': '계량소',
    'prop.scale.story': '누가 저울판 밑에 편자를 박아 놓았다. 광부 한 명당 하루에 편자 하나만큼의 빚. 그렇게 삼십 년이다.',
    'prop.scale.warn': '들어 올리면 저울이 기운다. {rim}턴 뒤 바깥쪽 널빤지가, {middle}턴 뒤 나머지가 잠기고 익사체 {count}구가 올라온다.',
    'prop.scale.take': '저울판에서 {gear|을/를} 들어 올린다',
    'prop.scale.leave': '저울판에 그대로 둔다',
    'log.scale_here': '구덩이 위에 왕실의 광석 저울이 기둥을 딛고 서 있다. 저울판에 무언가 놓여 있다.',
    'log.scale_take': '저울판에서 {gear|을/를} 들어 올렸다: {summary}',
    'log.scale_tips': '저울이 기울고 바닥이 내려앉는다. 늪에서 가져간 것은 모두 빚이다.',
    'log.scale_flood': '바깥쪽 널빤지 사이로 물이 솟는다. 익사체도 함께 올라온다.',
    'log.scale_flood_all': '마지막 널빤지까지 물에 잠긴다.',
    'canvas.scale_tips': '저울이 기운다!'
  };

  // Phones have no keys to name
  var PHONE = {
    en: { 'prop.subtitle': 'Tap a card twice to choose it. No turn passes until you do.' },
    ko: { 'prop.subtitle': '카드를 두 번 누르면 고른다. 고르기 전에는 턴이 지나지 않는다.' }
  };

  [['en', EN], ['ko', KO]].forEach(function (pair) {
    Object.keys(pair[1]).forEach(function (key) {
      I18n.STRINGS[pair[0]][key] = pair[1][key];
    });
  });

  NS.StageText = { PHONE: PHONE };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NS.StageText;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
