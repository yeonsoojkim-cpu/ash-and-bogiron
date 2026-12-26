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
    'canvas.scale_tips': 'THE SCALE TIPS!',

    // Candle Vigil, floor 7
    'prop.marfa.title': 'THE CANDLE VIGIL',
    'prop.marfa.story': '"Three candles. There were forty diggers, but tallow is dear."',
    'prop.marfa.story_employer': '"You again. I spent my silver on the beast, so there is none for this. Hold a candle."',
    'prop.marfa.rule': 'The bell tolls for {turns} turns. Wisps and Drowned Ones come to put out the light. They only strike whoever strikes them.',
    'prop.marfa.hold': 'Keep the vigil with her',
    'prop.marfa.hold.result': 'For each candle still lit at the end, one Drowned One fewer answers the Ferryman\'s bell.',
    'prop.marfa.leave': 'Row on without it',
    'log.vigil_here': 'Candlelight in a roofless chapel. Widow Marfa rows out here every night.',
    'log.vigil_start': 'The bell begins to toll. Keep the candles lit for {turns} turns.',
    'log.vigil_reach': '{monster} reaches for a candle.',
    'canvas.reaching': 'REACHING',
    'log.vigil_candle_out': 'Wet fingers close on a wick. Candles left: {left}.',
    'log.vigil_all': 'The bell stops. Three candles still burn, and the diggers lie down.',
    'log.vigil_some': 'The bell stops with {count} of 3 candles burning. Some of the diggers lie down.',
    'log.vigil_none': 'The last candle is out. Marfa says there is always tomorrow night.',
    'log.bell_unanswered': 'The bell tolls and nobody comes up. That digger is at rest.',
    'canvas.candle_out': 'CANDLE OUT',
    'canvas.at_rest': 'AT REST',
    'canvas.vigil': 'BELL {turns}t',

    // The Ferryman's fare, floor 9
    'prop.fare.title': 'THE FERRYMAN\'S FARE',
    'prop.fare.story': 'A fare box on a post, thirty years empty. The last boat is still owed: {cost} silver.',
    'prop.fare.pay': 'Pay him the {cost} silver he is owed',
    'prop.fare.pay.purse': '-{purse} silver now. He still fights, but the water will not rise.',
    'prop.fare.pay.both': '-{purse} silver now, and {owed} out of your pay at the Far Landing. He still fights, but the water will not rise.',
    'prop.fare.pay.owed': '{owed} silver out of your pay at the Far Landing. He still fights, but the water will not rise.',
    'prop.fare.leave': 'Keep your silver',
    'log.fare_here': 'There is a fare box on the causeway. Nobody has put anything in it for thirty years.',
    'log.fare_paid': 'He counts it twice. "Thirty years I\'ve rung that bell. You\'re the first to hear it." He puts out the lantern and picks up the pole.',
    'log.fare_effect': 'The Ferryman is paid. The water will not rise in this fight.',
    'log.fare_late': 'The Ferryman is up. The time for paying is over.',
    'village.breakdown_fare': 'The Ferryman\'s fare, taken out of your pay: -{owed} silver'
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
    'canvas.scale_tips': '저울이 기운다!',

    'prop.marfa.title': '촛불 밤샘',
    'prop.marfa.story': '"초는 세 자루야. 광부는 마흔이었는데, 양초가 비싸서."',
    'prop.marfa.story_employer': '"또 왔네. 은화는 괴물 값으로 다 써서 이번엔 줄 게 없어. 초나 좀 들고 있어."',
    'prop.marfa.rule': '종은 {turns}턴 동안 울린다. 도깨비불과 익사체가 불빛을 끄러 온다. 먼저 때리지 않으면 덤비지 않는다.',
    'prop.marfa.hold': '함께 촛불을 지킨다',
    'prop.marfa.hold.result': '끝까지 켜진 초 한 자루마다 나루지기의 종소리에 답하는 익사체가 하나씩 줄어든다.',
    'prop.marfa.leave': '그냥 지나간다',
    'log.vigil_here': '지붕 없는 예배당에 촛불이 보인다. 마르파 과부가 밤마다 노를 저어 오는 곳이다.',
    'log.vigil_start': '종이 울리기 시작한다. {turns}턴 동안 촛불을 지켜라.',
    'log.vigil_reach': '{monster|이/가} 촛불로 손을 뻗는다.',
    'canvas.reaching': '손을 뻗음',
    'log.vigil_candle_out': '젖은 손가락이 심지를 쥔다. 남은 초: {left}자루.',
    'log.vigil_all': '종이 멎는다. 초 세 자루가 모두 타고 있고, 광부들이 자리에 눕는다.',
    'log.vigil_some': '종이 멎는다. 초 3자루 가운데 {count}자루가 타고 있다. 광부 몇이 자리에 눕는다.',
    'log.vigil_none': '마지막 초가 꺼졌다. 마르파는 내일 밤도 있다고 한다.',
    'log.bell_unanswered': '종이 울리지만 아무도 올라오지 않는다. 그 광부는 쉬고 있다.',
    'canvas.candle_out': '촛불 꺼짐',
    'canvas.at_rest': '잠들었다',
    'canvas.vigil': '종 {turns}턴',

    'prop.fare.title': '나루지기의 뱃삯',
    'prop.fare.story': '말뚝에 걸린 뱃삯 통. 삼십 년째 비어 있다. 마지막 배의 삯이 아직 밀려 있다: 은화 {cost}닢.',
    'prop.fare.pay': '밀린 뱃삯 은화 {cost}닢을 낸다',
    'prop.fare.pay.purse': '지금 은화 -{purse}닢. 싸움은 피할 수 없지만 물은 차오르지 않는다.',
    'prop.fare.pay.both': '지금 은화 -{purse}닢, 나머지 {owed}닢은 건너편 나루에서 받을 보수에서 뺀다. 싸움은 피할 수 없지만 물은 차오르지 않는다.',
    'prop.fare.pay.owed': '은화 {owed}닢을 건너편 나루에서 받을 보수에서 뺀다. 싸움은 피할 수 없지만 물은 차오르지 않는다.',
    'prop.fare.leave': '은화를 아낀다',
    'log.fare_here': '둑길에 뱃삯 통이 걸려 있다. 삼십 년 동안 아무도 넣은 적이 없다.',
    'log.fare_paid': '그는 은화를 두 번 센다. "삼십 년을 종을 쳤는데, 들은 건 네가 처음이군." 등불을 끄고 삿대를 집어 든다.',
    'log.fare_effect': '나루지기가 뱃삯을 받았다. 이번 싸움에서는 물이 차오르지 않는다.',
    'log.fare_late': '나루지기가 일어섰다. 뱃삯을 낼 때는 지났다.',
    'village.breakdown_fare': '보수에서 뺀 나루지기의 뱃삯: 은화 -{owed}닢'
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
