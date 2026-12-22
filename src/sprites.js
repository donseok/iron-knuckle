// 도트 그림 자료(작업 2.4). 문자열 배열 + 색상표로 만든 새 캐릭터. '.' 은 투명, 모두 오른쪽을 본다.
// 프레임의 아래 중앙이 발 위치다. 브라우저 전용 객체를 쓰지 않는다 — Node 에서도 불러온다.

/** 줄들을 cols 칸으로 맞춘다(오른쪽을 '.' 로 채움) */
const frame = (cols, ...parts) => Object.freeze(parts.flat().map((row) => row.padEnd(cols, '.')))

// ── player: 안전모와 작업복의 공장 작업자 ─────────────────────
const P = (...parts) => frame(24, ...parts)
const P_HEAD = [
  '.........YYYYYY',
  '.......YYYYYYYYYY',
  '.......YYYYYYYYYY',
  '......yyyyyyyyyyyyy',
  '........SSSSSSSS',
  '........SSSSSESS',
  '........SSSSSSSS',
  '.........SSSSss',
]
const P_TORSO = [
  '.......BBBBBBBBBB',
  '......BBBBBBBBBBBB',
  '.....BBbBBWWBBbBBB',
  '.....BBbBBBBBBbBBB',
  '.....BBbWWWWWWbBBB',
  '.....SSbBBBBBBbSSB',
  '.....GGbBBBBBBbGG',
  '.....GGkkkkkkkkGG',
]
const P_LEGS = [
  '........bbbbbbbb',
  '........BBBbbBBB',
  '........BBB..BBB',
  '........BBB..BBB',
  '........BBB..BBB',
  '........BBB..BBB',
  '........BBB..BBB',
  '.......KKKK..KKKK',
  '.......KKKK..KKKKK',
  '.......KKKK..KKKKK',
]
const P_STEP_A = [
  '........bbbbbbbb',
  '.......BBBBbbBBB',
  '.......BBB...BBBB',
  '......BBB.....BBB',
  '......BBB.....BBB',
  '.....BBB.......BBB',
  '.....BBB.......BBB',
  '....KKKK.......KKKK',
  '....KKKK.......KKKKK',
  '....KKK........KKKKK',
]
const P_STEP_B = [
  '........bbbbbbbb',
  '.........BBBBBB',
  '.........BBBBB',
  '.........BBBBB',
  '........BBBBBBB',
  '........BBB.BBB',
  '.......BBB..BBB',
  '.......KKK..KKKK',
  '......KKKK..KKKKK',
  '............KKKKK',
]
const player = {
  idle: [P(P_HEAD, P_TORSO, P_LEGS)],
  walk: [P(P_HEAD, P_TORSO, P_STEP_A), P(P_HEAD, P_TORSO, P_STEP_B)],
  jump: [P(P_HEAD, P_TORSO, [
    '........bbbbbbbb',
    '.......BBBBbbBBBB',
    '......BBBB....BBBB',
    '......BBB......BBB',
    '.....KKKK.....BBB',
    '.....KKKK....KKKK',
    '.............KKKKK',
  ])],
  crouch: [P([
    '.........YYYYYY',
    '.......YYYYYYYYYY',
    '.......YYYYYYYYYY',
    '......yyyyyyyyyyyyy',
    '........SSSSSESS',
    '........SSSSSSSS',
    '.......BBBBBBBBB',
    '.....BBBBBBBBBBBB',
    '.....BBbBBWWBBbBBB',
    '.....BBbWWWWWWbSSGG',
    '.....SSbBBBBBBbBBGG',
    '.....GGkkkkkkkkk',
    '.......bbbbbbbbbbbb',
    '......BBBBbbbbBBBBB',
    '......BBB......BBB',
    '.....BBB.......BBB',
    '.....KKKK......KKKK',
    '.....KKKKK.....KKKKK',
  ])],
  punch: [P(P_HEAD, [
    '.......BBBBBBBBBB',
    '......BBBBBBBBBBBB',
    '.....BBbBBWWBBBBBBBBGGG',
    '.....BBbBBBBBBBBBBSSGGGG',
    '.....BBbWWWWWWbb....GGG',
    '.....SSbBBBBBBb',
    '.....GGbBBBBBBb',
    '.....GGkkkkkkkk',
  ], P_LEGS)],
  kick: [P(P_HEAD, P_TORSO, [
    '........bbbbbbbbBBB',
    '........BBBbbBBBBBBBKK',
    '........BBB....BBBBBKKK',
    '........BBB........KKKK',
    '........BBB',
    '........BBB',
    '........BBB',
    '.......KKKK',
    '.......KKKKK',
    '.......KKKKK',
  ])],
  jumpkick: [P(P_HEAD, P_TORSO, [
    '........bbbbbbbbB',
    '.......BBBBBBBBBBB',
    '......BBBB...BBBBBB',
    '.....KKKK......BBBBBKK',
    '.....KKK.........BBKKKK',
    '...................KKK',
  ])],
  hurt: [P([
    '.....YYYYYY',
    '...YYYYYYYYYY',
    '...YYYYYYYYYY',
    '..yyyyyyyyyyyyy',
    '....SSSSSSSS',
    '....SSSEESSS',
    '....SSSSSSSS',
    '.....SSssSS',
    '....GGBBBBBBBBB',
    '....GGBBBBBBBBBBB',
    '......BBbBBWWBBbBSS',
    '......BBbBBBBBBbBGG',
    '.......BbWWWWWWbBGG',
    '.......BbBBBBBBbB',
    '........bBBBBBBb',
    '........kkkkkkkk',
  ], P_LEGS.slice(0, 2), [
    '........BBB..BBB',
    '.......BBB....BBB',
    '.......BBB....BBB',
    '......BBB......BBB',
    '......BBB......BBB',
    '.....KKKK......KKKK',
    '.....KKKK......KKKKK',
    '.....KKK.......KKKKK',
  ])],
  down: [frame(28, [
    '...YYY',
    '..YYYYy',
    '.YYYYYySSS',
    '.YYYYYySESBBBBBBBB',
    '.YYYYYySSSBBWBBBBBbbbBBB',
    '..YYYYySSBBBWBBBBBbBBBBBKKK',
    '...YYyySSBBBWBBBBkbBBBBBKKKK',
    '......GGGBBBBBBBBkbBB..BKKKK',
    '......GGGbbbbbbbbkbbbbbbKKKK',
    '.........bbbbbbbbbbbbbbbbKK',
  ])],
}

// ── grunt: 네모 머리의 회녹색 운반 로봇 ───────────────────────
const G = (...parts) => frame(20, ...parts)
const G_HEAD = [
  '....MMMMMMMMMMMM',
  '....MggggggggggM',
  '....MgddddddddgM',
  '....MgddddOOdOgM',
  '....MgddddOOdOgM',
  '....MggggggggggM',
  '....MMMMMMMMMMMM',
  '........dddd',
]
const G_TORSO = [
  '...MMMMMMMMMMMMMM',
  '..ddMggggggggggMdd',
  '..ddMgOOggggggMgdd',
  '..ddMggggddddgMgdd',
  '..ddMggggggggggMdd',
  '..MMMggggddddgMMMM',
  '..MMMMMMMMMMMMMMMM',
  '......dddddddd',
]
const G_LEGS = [
  '......dddddddd',
  '.....ddd....ddd',
  '.....ddd....ddd',
  '.....MMM....MMM',
  '.....MMM....MMM',
  '.....MMM....MMM',
  '.....MMM....MMM',
  '....MMMM....MMMM',
  '....MMMMM...MMMMM',
  '....ddddd...ddddd',
]
const G_STEP = (a) => [
  '......dddddddd',
  '....ddd......ddd',
  '...ddd........ddd',
  '...MMM........MMM',
  a ? '..MMM..........MMM' : '...MMM.......MMM',
  '..MMM..........MMM',
  '..MMM..........MMM',
  '.MMMM..........MMMM',
  a ? '.MMMMM.........MMMMM' : '...............MMMMM',
  a ? '.ddddd.........ddddd' : '.ddddd.........ddddd',
]
const grunt = {
  idle: [G(G_HEAD, G_TORSO, G_LEGS)],
  walk: [G(G_HEAD, G_TORSO, G_STEP(true)), G(G_HEAD, G_TORSO, G_STEP(false))],
  punch: [G(G_HEAD, [
    '...MMMMMMMMMMMMMM',
    '..ddMgggggggggMMMMMM',
    '..ddMgOOggggggddddMM',
    '..ddMggggddddgMMMMMM',
  ], G_TORSO.slice(4), G_LEGS)],
  // 공격 예고: 뒤쪽 팔을 머리 위로 들고 주먹이 주황으로 달아오른다
  windup: [G([
    'OOO.MMMMMMMMMMMM',
    'OOO.MggggggggggM',
    'OOO.MgddddddddgM',
    '.dd.MgddddOOdOgM',
    '.dd.MgddddOOdOgM',
    '.dd.MggggggggggM',
    '.dd.MMMMMMMMMMMM',
    '.dd.....dddd',
    '.ddMMMMMMMMMMMMMM',
    '.ddMMggggggggggMdd',
    '....MgOOggggggMgdd',
    '....MggggddddgMgdd',
    '....MggggggggggMdd',
    '....MggggddddgMMMM',
    '....MMMMMMMMMMMMMM',
    '......dddddddd',
  ], G_LEGS)],
  hurt: [G(G_HEAD.map((r) => r.slice(2).replaceAll('OOdO', 'dOOd')), G_TORSO, G_LEGS)],
  down: [G([
    '.MMMMMM',
    '.MgdddM',
    '.MgdOdMMMMMMMMM',
    '.MgdddMgggggggM',
    '.MgdOdMgOOgggMddd',
    '.MgdddMggggddMdddMM',
    '.MggggMggggggMMMMMMM',
    '.MMMMMMMMMMMMMMMMMMM',
  ])],
}

// ── thrower: 둥근 돔과 안테나, 긴 팔의 보라색 투척 로봇 ────────
const T = (...parts) => frame(20, ...parts)
const T_HEAD = [
  '..........r',
  '.........rrr',
  '..........a',
  '.......VVVVVVV',
  '.....VVvvvvvvVV',
  '....VvvvvvvllllV',
  '....VvvvvvvllllV',
  '....VVVVVVVVVVVV',
  '.........aa',
]
const T_TORSO = [
  '.......VVVVVV',
  '....aaVvvvvvvVaa',
  '...aa.VvvllvvV.aa',
  '..aa..VvvllvvV..aa',
  '..aa..VvvvvvvV..aa',
  '..aa...VVVVVV...aa',
  '.aaa....aaaa....aaa',
  '.a.a...VVVVVV...a.a',
]
const T_LEGS = [
  '........a..a',
  '.......aa..aa',
  '.......a....a',
  '......aa....aa',
  '......a......a',
  '.....aa......aa',
  '.....aa......aa',
  '....VVVV....VVVV',
  '...VVVVVV..VVVVVV',
]
const thrower = {
  idle: [T(T_HEAD, T_TORSO, T_LEGS)],
  walk: [
    T(T_HEAD, T_TORSO, [
      '........a..a', '.......a....a', '......a......a', '.....a........a', '....a..........a',
      '...aa..........aa', '...aa..........aa', '..VVVV........VVVV', '.VVVVVV......VVVVVV',
    ]),
    T(T_HEAD, T_TORSO, [
      '........a..a', '........a..a', '........aaaa', '.........aa', '........aaa',
      '.......aa.aa', '......aa..aa', '......VV..VVVV', '..........VVVVVV',
    ]),
  ],
  punch: [T(T_HEAD, [
    '.......VVVVVV.....rr',
    '....aaVvvvvvvVaaaarr',
    '...aa.VvvllvvV',
    '..aa..VvvllvvV',
    '..aa..VvvvvvvV',
    '..aa...VVVVVV',
    '.aaa....aaaa',
    '.a.a...VVVVVV',
  ], T_LEGS)],
  hurt: [T(T_HEAD.map((r) => r.slice(2).replaceAll('llll', 'rrrr')), T_TORSO, T_LEGS)],
  down: [T([
    '...VVVV',
    '..VvvvvV',
    '.VvvllvvVVVVVVV',
    'rVvvllvvVvvllvV.aaaa',
    'rVvvvvvvVvvllvVaa..a',
    '.VVVVVVVVVVVVVVaaaVV',
    '...aaaaaaaaaaaaaaVVV',
  ])],
}

// ── boss: 넓은 어깨, 검붉은 강철, 주황 노심의 압연 거인 로봇 ────
const B = (...parts) => frame(26, ...parts)
const B_HEAD = [
  '.........IIIIIIII',
  '........IiiiiiiiiI',
  '........IiiiCCiCCI',
  '........IiiiiiiiiI',
  '.........IIIIIIII',
]
const B_TORSO = [
  '..IIIIII.IiiiiiI.IIIIII',
  '.IRRRRRRIIIIIIIIIRRRRRRI',
  'IRRRRRRRRiiiiiiiRRRRRRRRI',
  'IRRRRRRRiiCCCCCiiRRRRRRRI',
  'IRRRIIRRiCCccccCiRRIIRRRI',
  '.IRRI.IRiCcccccCiRI.IRRI',
  '.IRRI.IRiCCccccCiRI.IRRI',
  '.IiiI.IRiiCCCCCiiRI.IiiI',
  'IiiiiIIRRiiiiiiiRRIIiiiiI',
  'IiiiiI.IRRRRRRRRRI.IiiiiI',
  'IiiiiI..IIIIIIIII..IiiiiI',
  '.IIII...IiiCCCiiI...IIII',
]
const B_LEGS = [
  '......IIRRRI.IRRRII',
  '......IRRRRI.IRRRRI',
  '......IRRRRI.IRRRRI',
  '......IiiiiI.IiiiiI',
  '......IRRRRI.IRRRRI',
  '......IRRRRI.IRRRRI',
  '.....IIRRRRI.IRRRRII',
  '....IiiiiiiI.IiiiiiiI',
  '....IiiiiiiI.IiiiiiiI',
  '....IIIIIIII.IIIIIIII',
]
const B_STEP = (a) => [
  '......IIRRRI.IRRRII',
  '.....IRRRRI...IRRRRI',
  '....IRRRRI.....IRRRRI',
  '....IiiiiI.....IiiiiI',
  '...IRRRRI.......IRRRRI',
  '...IRRRRI.......IRRRRI',
  '..IIRRRRI.......IRRRRII',
  a ? '.IiiiiiiI.......IiiiiiiI' : '......................I',
  a ? '.IiiiiiiI.......IiiiiiiI' : '.IiiiiiiI.......IiiiiiiI',
  a ? '.IIIIIIII.......IIIIIIII' : '.IIIIIIII......IIIIIIIII',
]
const boss = {
  idle: [B(B_HEAD, B_TORSO, B_LEGS)],
  walk: [B(B_HEAD, B_TORSO, B_STEP(true)), B(B_HEAD, B_TORSO, B_STEP(false))],
  punch: [B(B_HEAD, B_TORSO.slice(0, 3), [
    'IRRRRRRRiiCCCCCiiRRRRRRRRI',
    'IRRRIIRRiCCccccCiRRRRIiiiI',
    '.IRRI.IRiCcccccCiRRRIiiiiI',
    '.IRRI.IRiCCccccCiRI.IiiiiI',
    '.IiiI.IRiiCCCCCiiRI..IIII',
    'IiiiiIIRRiiiiiiiRRI',
    'IiiiiI.IRRRRRRRRRI',
    'IiiiiI..IIIIIIIII',
    '.IIII...IiiCCCiiI',
  ], B_LEGS)],
  // 공격 예고: 뒤쪽 팔을 머리 위로 들고 주먹에 노심의 주황빛이 모인다
  windup: [B([
    '.CCCC....IIIIIIII',
    'CccccC..IiiiiiiiiI',
    'CccccC..IiiiCCiCCI',
    '.CCCC...IiiiiiiiiI',
    '.IiiI....IIIIIIII',
    '.IiiIIII.IiiiiiI.IIIIII',
    '.IRRRRRRIIIIIIIIIRRRRRRI',
    'IRRRRRRRRiiiiiiiRRRRRRRRI',
    '..RRRRRRiiCCCCCiiRRRRRRRI',
    '......IRiCCccccCiRRIIRRRI',
    '......IRiCcccccCiRI.IRRI',
    '......IRiCCccccCiRI.IRRI',
    '......IRiiCCCCCiiRI.IiiI',
    '......IRRiiiiiiiRRIIiiiiI',
    '.......IRRRRRRRRRI.IiiiiI',
    '........IIIIIIIII..IiiiiI',
    '........IiiCCCiiI...IIII',
  ], B_LEGS)],
  hurt: [B(B_HEAD.map((r) => r.slice(2).replaceAll('CCiCC', 'ccicc')), B_TORSO, B_LEGS)],
  down: [B([
    '.IIIII',
    'IiiiiiI..IIIIII',
    'IiCCiiI.IRRRRRRI',
    'IiiiiiIIRRiCCiRRIIIIII',
    'IiCCiiIRRiCccCiRRIRRRRII',
    'IiiiiiIRRiiCCiiRRIRRRRiiI',
    '.IIIIIIRRRRRRRRRRIIRRRiiiI',
    '..IiiiiIIIIIIIIIIIIIIIIiiI',
    '..IIIIIIIIIIIIIIIIIIIIIIII',
  ])],
}

export const SPRITES = Object.freeze({
  player: Object.freeze({
    scale: 2,
    palette: Object.freeze({
      Y: '#ffd21f', y: '#c99200', S: '#f0b98a', s: '#c98f64', E: '#2a1c14',
      B: '#2f6fd6', b: '#1f478f', W: '#d8f0ff', G: '#9aa3ad', K: '#3a2a20', k: '#6b4a2a',
    }),
    frames: Object.freeze(player),
  }),
  grunt: Object.freeze({
    scale: 2,
    palette: Object.freeze({ M: '#4f6357', g: '#8aa891', d: '#34423a', O: '#ff9a1f' }),
    frames: Object.freeze(grunt),
  }),
  thrower: Object.freeze({
    scale: 2,
    palette: Object.freeze({ V: '#5b2d8c', v: '#9a5fd0', l: '#d9b8ff', a: '#8d82a6', r: '#ff5a3c' }),
    frames: Object.freeze(thrower),
  }),
  boss: Object.freeze({
    scale: 3,
    palette: Object.freeze({ I: '#2b2226', i: '#5a4a50', R: '#8c2a24', C: '#ff7a18', c: '#ffd060' }),
    frames: Object.freeze(boss),
  }),
})

/** state 의 프레임 하나. 없는 state 는 idle, frameIndex 는 음수를 포함해 순환한다 */
export function getSprite(kind, state, frameIndex = 0) {
  const { frames } = SPRITES[kind]
  const list = frames[state] ?? frames.idle
  return list[((frameIndex % list.length) + list.length) % list.length]
}
