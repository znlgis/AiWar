import type { OpsCampaign, OpsCityDef, OpsRoadDef, OpsArmyDef, DecisionNodeDef, Difficulty, DifficultyId, MapTerrain } from '@aiwar/sim'

// 长平之战（前 260）地图按档案第 3 节的坐标表照抄：西起咸阳、东至邯郸，北到晋阳、离石，
// 南接洛邑、荥阳。十七城分属秦（咸阳、栎阳、安邑、野王、高都）、赵（上党诸城、邯郸、
// 武安、邢、晋阳、离石）、韩（洛邑、荥阳）。坐标只保证两城间距不小于 55、全部落在
// 760×660 之内；秦军东出的轴心是咸阳—安邑—野王—长平，赵军粮道是邯郸—武安—长平。
const cities: OpsCityDef[] = [
  { id: 'xianyang', name: '咸阳', x: 130, y: 350, owner: 'qin', kind: 'capital', terrain: 'plain', garrison: 20000, wall: 2.6, grain: 90 },
  { id: 'liyang', name: '栎阳', x: 190, y: 300, owner: 'qin', kind: 'city', terrain: 'plain', garrison: 8000, wall: 1.8, grain: 40 },
  { id: 'anyi', name: '安邑', x: 260, y: 330, owner: 'qin', kind: 'city', terrain: 'mountain', garrison: 12000, wall: 2.0, grain: 45 },
  { id: 'yewang', name: '野王', x: 330, y: 390, owner: 'qin', kind: 'fort', terrain: 'mountain', garrison: 15000, wall: 1.9, grain: 40 },
  { id: 'gaodu', name: '高都', x: 340, y: 295, owner: 'qin', kind: 'city', terrain: 'mountain', garrison: 7000, wall: 1.6, grain: 25 },
  { id: 'changzi', name: '长子', x: 415, y: 260, owner: 'zhao', kind: 'city', terrain: 'mountain', garrison: 9000, wall: 1.8, grain: 30 },
  { id: 'changping', name: '长平', x: 440, y: 335, owner: 'zhao', kind: 'fort', terrain: 'mountain', garrison: 22000, wall: 2.2, grain: 55 },
  { id: 'danhe', name: '丹河谷', x: 510, y: 300, owner: 'zhao', kind: 'fort', terrain: 'river', garrison: 8000, wall: 1.6, grain: 20 },
  { id: 'duanshi', name: '端氏', x: 385, y: 400, owner: 'zhao', kind: 'city', terrain: 'mountain', garrison: 5000, wall: 1.4, grain: 15 },
  { id: 'guanglang', name: '光狼城', x: 500, y: 390, owner: 'zhao', kind: 'fort', terrain: 'mountain', garrison: 4000, wall: 1.5, grain: 12 },
  { id: 'handan', name: '邯郸', x: 590, y: 215, owner: 'zhao', kind: 'capital', terrain: 'plain', garrison: 20000, wall: 2.6, grain: 80 },
  { id: 'wuan', name: '武安', x: 565, y: 282, owner: 'zhao', kind: 'city', terrain: 'plain', garrison: 7000, wall: 1.7, grain: 30 },
  { id: 'xing', name: '邢', x: 655, y: 175, owner: 'zhao', kind: 'city', terrain: 'plain', garrison: 5000, wall: 1.6, grain: 25 },
  { id: 'jinyang', name: '晋阳', x: 330, y: 175, owner: 'zhao', kind: 'city', terrain: 'mountain', garrison: 9000, wall: 2.1, grain: 35 },
  { id: 'lishi', name: '离石', x: 235, y: 195, owner: 'zhao', kind: 'fort', terrain: 'mountain', garrison: 4000, wall: 1.7, grain: 15 },
  { id: 'luoyi', name: '洛邑', x: 355, y: 480, owner: 'han', kind: 'city', terrain: 'plain', garrison: 6000, wall: 1.7, grain: 28 },
  { id: 'xingyang', name: '荥阳', x: 400, y: 520, owner: 'han', kind: 'city', terrain: 'plain', garrison: 5000, wall: 1.6, grain: 22 },
]

// 单边 1–3 日；秦军东出的主线（咸阳—栎阳—安邑—野王—长平）共 8 日，赵军自邯郸入上党 3 日，
// 自晋阳南下长平 3 日。端氏道（高都—端氏）与丹河谷（丹河—端氏）是秦奇兵绕后的两条路，
// 端氏—武安是赵军粮道在图上最脆的一段。
const roads: OpsRoadDef[] = [
  { id: 'r1', from: 'xianyang', to: 'liyang', days: 2, kind: 'road' },
  { id: 'r2', from: 'liyang', to: 'anyi', days: 2, kind: 'road' },
  { id: 'r3', from: 'anyi', to: 'yewang', days: 2, kind: 'road' },
  { id: 'r4', from: 'yewang', to: 'gaodu', days: 1, kind: 'road' },
  { id: 'r5', from: 'yewang', to: 'changping', days: 2, kind: 'mountain', name: '太行陉' },
  { id: 'r6', from: 'yewang', to: 'luoyi', days: 2, kind: 'road' },
  { id: 'r7', from: 'gaodu', to: 'changzi', days: 1, kind: 'road' },
  { id: 'r8', from: 'gaodu', to: 'changping', days: 2, kind: 'mountain' },
  { id: 'r9', from: 'gaodu', to: 'duanshi', days: 3, kind: 'mountain', name: '端氏道' },
  { id: 'r10', from: 'changzi', to: 'changping', days: 1, kind: 'road' },
  { id: 'r11', from: 'changzi', to: 'jinyang', days: 2, kind: 'mountain' },
  { id: 'r12', from: 'changping', to: 'danhe', days: 1, kind: 'river', name: '丹水' },
  { id: 'r13', from: 'changping', to: 'wuan', days: 2, kind: 'road' },
  { id: 'r14', from: 'danhe', to: 'duanshi', days: 1, kind: 'river', name: '丹水' },
  { id: 'r15', from: 'danhe', to: 'guanglang', days: 1, kind: 'road' },
  { id: 'r16', from: 'danhe', to: 'wuan', days: 2, kind: 'river' },
  { id: 'r17', from: 'duanshi', to: 'wuan', days: 2, kind: 'mountain', name: '粮道' },
  { id: 'r18', from: 'duanshi', to: 'luoyi', days: 2, kind: 'road' },
  { id: 'r19', from: 'guanglang', to: 'wuan', days: 2, kind: 'road' },
  { id: 'r20', from: 'wuan', to: 'handan', days: 1, kind: 'road' },
  { id: 'r21', from: 'handan', to: 'xing', days: 2, kind: 'road' },
  { id: 'r22', from: 'handan', to: 'jinyang', days: 3, kind: 'road' },
  { id: 'r23', from: 'jinyang', to: 'lishi', days: 2, kind: 'mountain' },
  { id: 'r24', from: 'lishi', to: 'anyi', days: 2, kind: 'mountain' },
  { id: 'r25', from: 'luoyi', to: 'xingyang', days: 2, kind: 'road' },
  { id: 'r26', from: 'xingyang', to: 'duanshi', days: 3, kind: 'road' },
  { id: 'r27', from: 'xingyang', to: 'yewang', days: 3, kind: 'road' },
]

// 兵力按档案第 2 节取约数：赵军四部合计约四十二万，秦军六部合计约五十八万。
// 秦军的「奇兵」只有两万五千，却是这一仗的胜负手：它不进正面，只走端氏道断粮。
const armies: OpsArmyDef[] = [
  { id: 'zhao-lianpo', name: '赵军前军', faction: 'zhao', commander: '廉颇', troops: 120000, type: 'infantry', morale: 74, fatigue: 12, training: 1.0, foodDays: 22, city: 'changping', stealth: 0.2 },
  { id: 'zhao-main', name: '赵军主力', faction: 'zhao', commander: '赵括', troops: 230000, type: 'infantry', morale: 70, fatigue: 8, training: 0.95, foodDays: 26, city: 'handan', stealth: 0.2 },
  { id: 'zhao-bianqi', name: '赵边骑', faction: 'zhao', commander: '边骑校尉', troops: 30000, type: 'cavalry', morale: 78, fatigue: 10, training: 1.1, foodDays: 18, city: 'jinyang', stealth: 0.25 },
  { id: 'zhao-grain', name: '赵军粮队', faction: 'zhao', commander: '转输校尉', troops: 40000, type: 'mixed', morale: 64, fatigue: 14, training: 0.9, foodDays: 30, city: 'wuan', stealth: 0.3 },
  { id: 'qin-wanghe', name: '秦前军', faction: 'qin', commander: '王龁', troops: 180000, type: 'infantry', morale: 76, fatigue: 14, training: 1.05, foodDays: 20, city: 'yewang', stealth: 0.2 },
  { id: 'qin-main', name: '秦军本营', faction: 'qin', commander: '白起', troops: 220000, type: 'mixed', morale: 80, fatigue: 10, training: 1.1, foodDays: 24, city: 'anyi', stealth: 0.2 },
  { id: 'qin-qibing', name: '秦奇兵', faction: 'qin', commander: '奇兵校尉', troops: 25000, type: 'cavalry', morale: 82, fatigue: 10, training: 1.15, foodDays: 16, city: 'gaodu', stealth: 0.5 },
  { id: 'qin-qi', name: '秦骑', faction: 'qin', commander: '骑校尉', troops: 5000, type: 'cavalry', morale: 80, fatigue: 6, training: 1.1, foodDays: 18, city: 'liyang', stealth: 0.35 },
  { id: 'qin-hedong', name: '河东守军', faction: 'qin', commander: '河东守将', troops: 70000, type: 'infantry', morale: 70, fatigue: 8, training: 1.0, foodDays: 24, city: 'xianyang', stealth: 0.15 },
  { id: 'qin-yewang', name: '野王后队', faction: 'qin', commander: '后队校尉', troops: 80000, type: 'infantry', morale: 72, fatigue: 12, training: 1.0, foodDays: 22, city: 'yewang', stealth: 0.2 },
]

const decisions: DecisionNodeDef[] = [
  {
    id: 'd1', title: '上党降赵：受还是不受', prompt: '上党守臣以十七城来降。秦军东出在即，受其地则与秦相拒，不受则秦人取之。',
    options: [
      { id: 'opt1', label: '受其地，遣军入上党', desc: '据丹河、长平之险，与秦争上党。', hint: '历史选择。', recommended: true },
      { id: 'opt2', label: '拒不纳降，守邯郸以西', desc: '不替韩人守土，赵军退保武安、邯郸。', hint: '失上党之险。' },
      { id: 'opt3', label: '受地而只遣偏师', desc: '名受其地，实不重兵，留主力于邯郸。', hint: '两不得。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd2', title: '初战：前出还是固垒', prompt: '前军已入长平。秦前军自野王东来，诸将请战。',
    options: [
      { id: 'opt1', label: '前出与秦军决战', desc: '趁秦军初至，前出丹河迎击。', hint: '历史选择：赵军初战不利。', recommended: true },
      { id: 'opt2', label: '深沟高垒，固守长平', desc: '据壁垒不战，待其粮尽。', hint: '稳，然庙堂不容久持。' },
      { id: 'opt3', label: '弃长平前哨，退守丹河', desc: '收兵于丹河谷，缩短防线。', hint: '弃前哨，失先机。' },
    ],
    defaultOption: 'opt2',
  },
  {
    id: 'd3', title: '庙堂催战：换将还是持重', prompt: '邯郸来使：赵廷以军久不出、粮道日长，催前军速战，并议以赵括代廉颇。',
    options: [
      { id: 'opt1', label: '换赵括为将，全军出击', desc: '悉发主力渡丹河，求一战而定。', hint: '历史选择。', recommended: true },
      { id: 'opt2', label: '坚持廉颇持重之策', desc: '抗命不战，仍以壁垒困秦军。', hint: '逆庙堂之意，然保军。' },
      { id: 'opt3', label: '增兵固守，再筑壁垒', desc: '自邯郸再发一军，加固长平—丹河。', hint: '折中之策，仍未解粮道之患。' },
    ],
    defaultOption: 'opt2',
  },
  {
    id: 'd4', title: '白起佯败：追还是不追', prompt: '秦前军忽退，弃野王以东数垒。斥候报秦军本营已东来，旗号不明。',
    options: [
      { id: 'opt1', label: '全军追击，乘胜逐北', desc: '趁秦军退却，悉众追之。', hint: '历史选择：入其彀中。', recommended: true },
      { id: 'opt2', label: '先遣斥候，探其虚实', desc: '按兵三日，窥明敌情再动。', hint: '慢，但可辨真伪。' },
      { id: 'opt3', label: '按兵不动，还守壁垒', desc: '不逐其退，守长平如故。', hint: '稳，然士气与庙堂之议交困。' },
    ],
    defaultOption: 'opt3',
  },
  {
    id: 'd5', title: '粮道：护、战还是求援', prompt: '转输自邯郸经武安、端氏入长平，道里愈长。秦奇兵行踪不明。',
    options: [
      { id: 'opt1', label: '分兵护粮道', desc: '遣粮队与一部护军守端氏、武安之冲。', hint: '历史选择：奇兵仍断其道。', recommended: true },
      { id: 'opt2', label: '集中兵力求战', desc: '不护粮道，并力与秦军决战。', hint: '孤注一掷。' },
      { id: 'opt3', label: '遣使向齐楚求援', desc: '以粮道之危告诸侯，请其出兵。', hint: '求援在远，缓不济急。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd6', title: '被围：突围还是固守', prompt: '秦军分据端氏、丹河，前军与主力气息断绝。军中始有议弃军而走者。',
    options: [
      { id: 'opt1', label: '分四队突围', desc: '四队并出，各向一面冲之。', hint: '历史选择：突围不成。', recommended: true },
      { id: 'opt2', label: '固守待援', desc: '敛兵自守，候诸侯之师。', hint: '援军未必来。' },
      { id: 'opt3', label: '举军就降', desc: '不使部众久困于野。', hint: '战事即止，全军解甲。' },
    ],
    defaultOption: 'opt2',
  },
  {
    id: 'd7', title: '断粮之日：降、战还是夜遁', prompt: '军中绝粮已十余日，士卒饥疲，马食草根。诸将请决。',
    options: [
      { id: 'opt1', label: '罢战就降', desc: '以全军之众解甲，免部众久困。', hint: '历史选择。', recommended: true },
      { id: 'opt2', label: '死战到底', desc: '不降不遁，尽锐冲秦军本营。', hint: '成仁之路。' },
      { id: 'opt3', label: '分兵夜遁', desc: '弃辎重，乘夜分数道而走。', hint: '能走脱者，十无一二。' },
    ],
    defaultOption: 'opt2',
  },
  {
    id: 'd8', title: '战后：收容、退保还是议和', prompt: '长平既已收拾，邯郸震动。赵廷问：残部何在，防线何守？',
    options: [
      { id: 'opt1', label: '收容残部，重整行伍', desc: '就地收散卒，还屯长平。', hint: '历史选择。', recommended: true },
      { id: 'opt2', label: '退保晋阳', desc: '弃上党，退守晋阳、离石一线。', hint: '存军而失地。' },
      { id: 'opt3', label: '遣使议和', desc: '以地换兵，求一时之安。', hint: '秦人未必许。' },
    ],
    defaultOption: 'opt1',
  },
]

const difficulty: Record<DifficultyId, Difficulty> = {
  hist: { id: 'hist', name: '史实', scoreFactor: 1, label: '庙堂催战最急，秦军奇兵按史实路线出动', intelDelay: 1, strengthError: 0.2, falseReportPerTenDays: 0, scoutEfficiency: 1.3, enemyIntelQuality: 0.8, feintBreakChance: 0.05, decisionSeconds: 120, supplyFactor: 0.9, defaultQuality: 0.9 },
  normal: { id: 'normal', name: '普通', scoreFactor: 1.0, label: '秦军虚报兵力，催战按旬日至', intelDelay: 2, strengthError: 0.35, falseReportPerTenDays: 0.5, scoutEfficiency: 1.0, enemyIntelQuality: 1.0, feintBreakChance: 0.2, decisionSeconds: 100, supplyFactor: 1.0, defaultQuality: 0.65 },
  hard: { id: 'hard', name: '困难', scoreFactor: 1.0, label: '奇兵行踪难明，粮道耗损更速', intelDelay: 3, strengthError: 0.5, falseReportPerTenDays: 1.2, scoutEfficiency: 0.8, enemyIntelQuality: 1.2, feintBreakChance: 0.4, decisionSeconds: 80, supplyFactor: 1.1, defaultQuality: 0.35 },
  hell: { id: 'hell', name: '地狱', scoreFactor: 1.0, label: '情报含混，庙堂催战日急', intelDelay: 4, strengthError: 0.65, falseReportPerTenDays: 2, scoutEfficiency: 0.65, enemyIntelQuality: 1.4, feintBreakChance: 0.6, decisionSeconds: 60, supplyFactor: 1.2, defaultQuality: 0.1 },
}

const terrain: MapTerrain[] = [
  { kind: 'ridge', name: '太行山', points: [[300, 250], [345, 300], [370, 360], [400, 430], [430, 500]], weight: 2 },
  { kind: 'ridge', name: '吕梁山', points: [[230, 250], [255, 210], [300, 190], [340, 165]], weight: 1 },
  { kind: 'ridge', name: '上党高地', points: [[395, 295], [440, 335], [500, 330], [545, 300]], weight: 1 },
  { kind: 'river', name: '丹水', points: [[470, 240], [500, 300], [540, 330], [560, 380]], weight: 2 },
  { kind: 'river', name: '沁水', points: [[300, 360], [330, 390], [360, 440], [390, 470]], weight: 1 },
  { kind: 'pass', name: '端氏道', points: [[340, 295], [360, 350], [385, 400]], weight: 1 },
  { kind: 'pass', name: '太行陉', points: [[330, 390], [370, 370], [415, 355]], weight: 1 },
]

export const changpingCampaign: OpsCampaign = {
  meta: {
    id: 'changping-260bc',
    title: '长平之战',
    subtitle: '秦赵上党决战 · 公元前 260 年',
    era: '战国',
    premise: '上党降赵，秦军东出；两军夹丹河对峙，赵军粮道愈长，庙堂催战愈急。',
    dateLabel: '周赧王五十五年 · 长平对峙',
    startLabel: '第一日',
    playerRole: '赵军统帅（廉颇、赵括的军前视角，职务不具名）',
    background:
      '秦取韩之野王，上党道绝。上党守臣不愿入秦，以十七城降赵。赵受其地，遣军入上党，与秦军夹丹河对峙。秦军东出之师号称数十万，赵军亦悉发国内之众；两军壁垒相望，战不能决。赵军转输自邯郸经武安、端氏入长平，道里愈长；秦军远来，粮亦不继。庙堂以师老粮费，屡催速战。秦人乃以奇兵绕出端氏，绝赵军粮道。',
    objective: '守住长平—丹河防线、尽量保全赵军主力；撑到秦军粮尽或关东诸侯来援。',
    infoTip: '秦军实数不明，奇兵不过两万余，却专断粮道；赵廷催战一日急似一日。持重则失庙堂之意，浪战则堕秦人之计。',
    dossier: [
      { title: '上党之争', text: '秦伐韩取野王，上党道绝。上党守臣以十七城降赵，赵受之。秦以赵受上党为衅，遂东出攻赵。' },
      { title: '廉颇筑垒', text: '赵以廉颇为将，军于长平。秦军数挑战，赵军坚壁不出，欲以持久困秦。壁垒自长平连于丹河，转输不绝者数月。' },
      { title: '赵括代将', text: '赵廷以廉颇军久不出、粮道日长，议以赵括代之。赵括至军，悉更约束，出兵击秦。' },
      { title: '白起奇兵', text: '秦密以白起为上将军。白起佯败而退，赵军悉众逐之；别遣奇兵二万余绕出端氏，绝赵军壁垒之间的通道。' },
      { title: '断粮四十六日', text: '赵军前后断绝，粮道不通。军中绝粮，士卒饥疲，有相食者——此处只记「粮尽」「士卒饥疲」，不写细节。' },
      { title: '数字分歧', text: '赵军投入兵力有四十余万、四十五万等说；秦军有「发民年十五以上悉诣长平」之说，实数不可考。伤亡与降众数字各说不一，本作按量级处理。' },
      { title: '战后', text: '长平之后，赵之壮丁殆尽，国力大损，然邯郸未下；秦亦疲敝，不能遂灭赵。此役成为战国后期规模最大的一次会战。' },
    ],
    disclaimer: '本作以《史记》等公开史料为背景进行写意改编：地图、兵力、时间线均经游戏化处理；指挥层以职务与军前视角为主，关键人物保留姓名以便对照史书；数字与日期存在考据分歧，不代表严格战史。',
  },
  playerFaction: 'zhao',
  enemyFactions: ['qin'],
  factions: {
    zhao: { name: '赵国', color: '#3a6a8a', short: '赵' },
    qin: { name: '秦国', color: '#8a3b3b', short: '秦' },
    han: { name: '韩国', color: '#7a6a3a', short: '韩' },
    wei: { name: '魏国', color: '#5a7a4a', short: '魏' },
    chu: { name: '楚国', color: '#6a5a8a', short: '楚' },
  },
  mapWidth: 780,
  mapHeight: 660,
  terrain,
  cities,
  roads,
  armies,
  decisions,
  difficulty,
  balance: {
    battleIntensity: 0.86,
    ambushMultiplier: 1.9,
    routTroopRatio: 0.5,
    routMorale: 22,
    supplyFactor: 1,
    maxFoodDays: 24,
    resupplyDays: 3,
    siegeGarrisonLoss: 0.02,
    siegeGrainLoss: 1,
    desertionPerDay: 0.012,
    attackerLossCap: 0.05,
    defenderLossCap: 0.035,
  },
  weather: [
    { id: 'clear', label: '晴' },
    { id: 'rain', label: '雨' },
    { id: 'snow', label: '雪' },
    { id: 'fog', label: '雾' },
  ],
  rulesId: 'changping-260bc',
}
