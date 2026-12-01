import type {
  OpsCampaign, OpsCityDef, OpsRoadDef, OpsArmyDef, DecisionNodeDef, Difficulty, DifficultyId, MapTerrain,
} from '@aiwar/sim'

// 至德二载（757）睢阳之战：守军数千对燕军十余万。
// 坐标按 docs/09 §3.6 的 15 城表照录，任意两城间距均大于 55；道路按「汴州南下主线 + 江淮后路 + 外围策应」
// 三层铺设，日数即敌方各部的到位日，aiTick 的分波节奏全部按这些天数推。
const cities: OpsCityDef[] = [
  { id: 'suiyang', name: '睢阳', x: 470, y: 330, owner: 'tang', kind: 'capital', terrain: 'city', garrison: 6800, wall: 2.4, grain: 30 },
  { id: 'ningling', name: '宁陵', x: 430, y: 260, owner: 'tang', kind: 'city', terrain: 'plain', garrison: 2000, wall: 1.6, grain: 10 },
  { id: 'yongqiu', name: '雍丘', x: 380, y: 200, owner: 'tang', kind: 'city', terrain: 'plain', garrison: 3000, wall: 1.8, grain: 14 },
  { id: 'chenliu', name: '陈留', x: 330, y: 150, owner: 'yan', kind: 'city', terrain: 'plain', garrison: 5000, wall: 1.8, grain: 20 },
  { id: 'bianzhou', name: '汴州', x: 370, y: 110, owner: 'yan', kind: 'capital', terrain: 'plain', garrison: 12000, wall: 2.2, grain: 40 },
  { id: 'xuzhou', name: '徐州', x: 620, y: 200, owner: 'yan', kind: 'city', terrain: 'plain', garrison: 6000, wall: 1.9, grain: 22 },
  { id: 'pengcheng', name: '彭城', x: 560, y: 170, owner: 'yan', kind: 'city', terrain: 'plain', garrison: 5000, wall: 1.8, grain: 18 },
  { id: 'linhuai', name: '临淮', x: 620, y: 380, owner: 'tang', kind: 'city', terrain: 'river', garrison: 9000, wall: 2.1, grain: 45 },
  { id: 'sizhou', name: '泗州', x: 650, y: 450, owner: 'tang', kind: 'port', terrain: 'water', garrison: 3000, wall: 1.6, grain: 18 },
  { id: 'chuzhou', name: '楚州', x: 700, y: 500, owner: 'tang', kind: 'city', terrain: 'river', garrison: 5000, wall: 1.8, grain: 24 },
  { id: 'yangzhou', name: '扬州', x: 740, y: 430, owner: 'tang', kind: 'capital', terrain: 'river', garrison: 12000, wall: 2.2, grain: 60 },
  { id: 'qiao', name: '谯郡', x: 430, y: 420, owner: 'yan', kind: 'city', terrain: 'plain', garrison: 4000, wall: 1.7, grain: 14 },
  { id: 'bozhou', name: '亳州', x: 380, y: 470, owner: 'yan', kind: 'city', terrain: 'plain', garrison: 3500, wall: 1.6, grain: 12 },
  { id: 'xuchang', name: '许州', x: 260, y: 300, owner: 'yan', kind: 'city', terrain: 'plain', garrison: 8000, wall: 2.0, grain: 26 },
  { id: 'luoyang', name: '洛阳', x: 180, y: 180, owner: 'yan', kind: 'capital', terrain: 'plain', garrison: 20000, wall: 2.4, grain: 70 },
]

// 24 条道路。主线是汴州—陈留—雍丘—宁陵—睢阳（2/2/2/2 日），燕军主力自汴州南下约六日抵城；
// 江淮后路为睢阳—临淮（3 日）与临淮—泗州—楚州—扬州水陆一线；外围许州、谯郡、彭城三向皆有迂道相接。
const roads: OpsRoadDef[] = [
  { id: 's1', from: 'bianzhou', to: 'chenliu', days: 2, kind: 'road', name: '汴州道' },
  { id: 's2', from: 'chenliu', to: 'yongqiu', days: 2, kind: 'road' },
  { id: 's3', from: 'yongqiu', to: 'ningling', days: 2, kind: 'road' },
  { id: 's4', from: 'ningling', to: 'suiyang', days: 2, kind: 'road', name: '睢阳官道' },
  { id: 's5', from: 'suiyang', to: 'qiao', days: 3, kind: 'road' },
  { id: 's6', from: 'suiyang', to: 'linhuai', days: 3, kind: 'road', name: '求援道' },
  { id: 's7', from: 'linhuai', to: 'sizhou', days: 2, kind: 'river' },
  { id: 's8', from: 'sizhou', to: 'chuzhou', days: 1, kind: 'river' },
  { id: 's9', from: 'chuzhou', to: 'yangzhou', days: 2, kind: 'river', name: '淮扬运河' },
  { id: 's10', from: 'xuchang', to: 'chenliu', days: 3, kind: 'road' },
  { id: 's11', from: 'xuchang', to: 'bozhou', days: 2, kind: 'road' },
  { id: 's12', from: 'bozhou', to: 'suiyang', days: 3, kind: 'road' },
  { id: 's13', from: 'xuzhou', to: 'pengcheng', days: 1, kind: 'road' },
  { id: 's14', from: 'pengcheng', to: 'linhuai', days: 3, kind: 'road', name: '东道' },
  { id: 's15', from: 'luoyang', to: 'bianzhou', days: 3, kind: 'road' },
  { id: 's16', from: 'luoyang', to: 'xuchang', days: 2, kind: 'road' },
  { id: 's17', from: 'suiyang', to: 'pengcheng', days: 3, kind: 'road' },
  { id: 's18', from: 'qiao', to: 'bozhou', days: 2, kind: 'road' },
  { id: 's19', from: 'linhuai', to: 'yangzhou', days: 3, kind: 'river' },
  { id: 's20', from: 'bianzhou', to: 'pengcheng', days: 3, kind: 'road' },
  { id: 's21', from: 'xuchang', to: 'suiyang', days: 4, kind: 'road', name: '许睢间道' },
  { id: 's22', from: 'qiao', to: 'linhuai', days: 4, kind: 'road' },
  { id: 's23', from: 'sizhou', to: 'yangzhou', days: 2, kind: 'river' },
  { id: 's24', from: 'bianzhou', to: 'yongqiu', days: 4, kind: 'road', name: '汴南迂道' },
]

// 唐军四部约 1.9 万，燕军八部约 13.5 万。以少打多是本役的立意，靠城守（wall 2.4 + powerMod 随守城日数上浮）、
// 粮尽时限与「城可失、江淮不可失」的判定补足，不给燕军降智。
const armies: OpsArmyDef[] = [
  { id: 'tang-shou', name: '睢阳守军', faction: 'tang', commander: '守将', troops: 6800, type: 'infantry', morale: 82, fatigue: 10, training: 1.1, foodDays: 12, city: 'suiyang', stealth: 0.2 },
  { id: 'tang-xu', name: '许远部', faction: 'tang', commander: '副守', troops: 3000, type: 'infantry', morale: 78, fatigue: 8, training: 1.0, foodDays: 10, city: 'suiyang', stealth: 0.2 },
  { id: 'tang-nan', name: '南霁云部', faction: 'tang', commander: '突将', troops: 2000, type: 'cavalry', morale: 84, fatigue: 6, training: 1.15, foodDays: 12, city: 'suiyang', stealth: 0.5 },
  { id: 'tang-linhuai', name: '临淮援军', faction: 'tang', commander: '临淮镇将', troops: 7000, type: 'infantry', morale: 72, fatigue: 8, training: 1.0, foodDays: 18, city: 'linhuai', stealth: 0.3 },
  { id: 'yan-yin', name: '尹子奇本部', faction: 'yan', commander: '尹子奇', troops: 40000, type: 'mixed', morale: 74, fatigue: 8, training: 0.95, foodDays: 22, city: 'chenliu', stealth: 0.1 },
  { id: 'yan-main', name: '燕军主力', faction: 'yan', commander: '汴州行营', troops: 35000, type: 'infantry', morale: 72, fatigue: 8, training: 0.9, foodDays: 22, city: 'bianzhou', stealth: 0.1 },
  { id: 'yan-xu', name: '许州兵', faction: 'yan', commander: '许州镇将', troops: 20000, type: 'infantry', morale: 70, fatigue: 10, training: 0.9, foodDays: 18, city: 'xuchang', stealth: 0.1 },
  { id: 'yan-qiao', name: '谯郡兵', faction: 'yan', commander: '谯郡镇将', troops: 15000, type: 'infantry', morale: 68, fatigue: 12, training: 0.85, foodDays: 16, city: 'qiao', stealth: 0.15 },
  { id: 'yan-qi', name: '燕军骑兵', faction: 'yan', commander: '骑将', troops: 8000, type: 'cavalry', morale: 76, fatigue: 6, training: 1.05, foodDays: 18, city: 'bianzhou', stealth: 0.2 },
  { id: 'yan-siege', name: '攻城兵', faction: 'yan', commander: '攻城都尉', troops: 12000, type: 'mixed', morale: 70, fatigue: 10, training: 0.9, foodDays: 16, city: 'chenliu', stealth: 0.1 },
  { id: 'yan-luoyang', name: '洛阳守军', faction: 'yan', commander: '洛阳留守', troops: 20000, type: 'infantry', morale: 72, fatigue: 5, training: 0.9, foodDays: 25, city: 'luoyang', stealth: 0.05 },
  { id: 'yan-xuzhou', name: '徐州兵', faction: 'yan', commander: '徐州镇将', troops: 15000, type: 'infantry', morale: 70, fatigue: 10, training: 0.9, foodDays: 18, city: 'xuzhou', stealth: 0.1 },
]

// 八个决策节点：d1—d8 顺序触发。史实项均为 opt1；每个选项都落在旗标、变量、城邑或部队上，
// 不存在「选了等于没选」的空按钮。
const decisions: DecisionNodeDef[] = [
  {
    id: 'd1', title: '守不守睢阳', prompt: '燕军已自汴州南下，睢阳兵不满万。是据城而守，还是退保临淮、弃城而走？',
    options: [
      { id: 'opt1', label: '据城而守，屏蔽江淮', desc: '以孤城当大敌，拖住燕军南下之路。', hint: '历史选择。', recommended: true },
      { id: 'opt2', label: '退保临淮，全军南移', desc: '保存兵力，但睢阳门户洞开。', hint: '保守。' },
      { id: 'opt3', label: '弃城东走扬州', desc: '避战自保，江淮漕运再无遮护。', hint: '放弃。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd2', title: '城防：分段守城还是闭门死守', prompt: '燕军攻城之具渐集。守城之法，当如何定？',
    options: [
      { id: 'opt1', label: '分段守城，夜出袭扰', desc: '各校分陴而守，夜遣轻兵扰其营。', hint: '历史选择。', recommended: true },
      { id: 'opt2', label: '闭门死守，不出一步', desc: '省兵力，但敌军得以从容治攻具。', hint: '保守。' },
      { id: 'opt3', label: '开城逆击，挫其锋', desc: '以攻代守，风险极大。', hint: '冒险。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd3', title: '军粮日蹙：向何处求食', prompt: '城中积储日蹙，军士已有饥色。粮道既断，当如何？',
    options: [
      { id: 'opt1', label: '遣使向临淮求援求粮', desc: '江淮诸镇尚在，或可分兵来救。', hint: '历史选择。', recommended: true },
      { id: 'opt2', label: '夜出抄掠燕军屯粮', desc: '以战养战，能得一时之食。', hint: '险中求生。' },
      { id: 'opt3', label: '弃城突围，南就临淮', desc: '保全部众，但睢阳必失。', hint: '撤退。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd4', title: '求援使者：派谁突围', prompt: '临淮按兵不动。是否遣将突围，亲赴临淮请师？',
    options: [
      { id: 'opt1', label: '遣南霁云突围求援', desc: '以突将率轻骑出城，直趋临淮。', hint: '历史选择。', recommended: true },
      { id: 'opt2', label: '不遣使者，固守待变', desc: '省下兵力，但外援无从催起。', hint: '保守。' },
      { id: 'opt3', label: '多遣使者，分道请师', desc: '广求援于诸镇，出力多而收效未必。', hint: '广撒网。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd5', title: '临淮观望：再催还是改换门路', prompt: '使者还报：临淮诸将相顾，以「未奉朝命」为辞，终不发兵。当如何？',
    options: [
      { id: 'opt1', label: '再遣使催促', desc: '以孤城之危再请，史实所行。', hint: '历史选择。', recommended: true },
      { id: 'opt2', label: '放弃求援，专意守城', desc: '不再分心，士气难免受挫。', hint: '决绝。' },
      { id: 'opt3', label: '许以重利，诱其出兵', desc: '以财赋之利动之，或可换来援军。', hint: '改写。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd6', title: '燕军劝降：拒还是缓', prompt: '燕军遣使射书入城，许以官爵，言降者不罪。城中议论纷然。',
    options: [
      { id: 'opt1', label: '焚书拒降，登陴如故', desc: '断其念想，全城死守。', hint: '历史选择。', recommended: true },
      { id: 'opt2', label: '假意议和，缓其攻', desc: '借谈判换取数日修城之机。', hint: '权宜。' },
      { id: 'opt3', label: '开城出降', desc: '城即易手，江淮门户随之洞开。', hint: '不取。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd7', title: '城守将尽：死守还是突围', prompt: '城中粮尽，士卒饥疲，城守渐不能支。最后一步，当如何？',
    options: [
      { id: 'opt1', label: '死守至最后一刻', desc: '城在人在，为江淮争一日之缓。', hint: '历史选择。', recommended: true },
      { id: 'opt2', label: '率残部突围南走', desc: '保存余众，城则弃之。', hint: '突围。' },
      { id: 'opt3', label: '举城出降', desc: '城即易手，守土之责尽失。', hint: '不取。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd8', title: '后事：江淮与请功', prompt: '睢阳之事已近终局。江淮一路与守城将士之功，当如何处置？',
    options: [
      { id: 'opt1', label: '固守江淮，上表请功', desc: '以睢阳之守换江淮之全，请朝廷旌奖。', hint: '历史选择。', recommended: true },
      { id: 'opt2', label: '弃守南撤，退保扬州', desc: '舍江淮门户，退守江岸。', hint: '退。' },
      // 简报只给了两项，但 §2.5 要求每节点 3–4 个选项；补一项「不自请功」，
      // 与「请功」互为代价：不让军中趁胜争赏，士气小挫，江淮守备也不加强。
      { id: 'opt3', label: '上表自劾，听候朝命', desc: '不争功赏，静候处分；江淮守备不加强。', hint: '退让。' },
    ],
    defaultOption: 'opt1',
  },
]

const difficulty: Record<DifficultyId, Difficulty> = {
  hist: { id: 'hist', name: '史实', scoreFactor: 1, label: '情报较准，燕军各部到位较缓', intelDelay: 1, strengthError: 0.2, falseReportPerTenDays: 0, scoutEfficiency: 1.3, enemyIntelQuality: 0.8, feintBreakChance: 0.05, decisionSeconds: 120, supplyFactor: 0.9, defaultQuality: 0.9 },
  normal: { id: 'normal', name: '普通', scoreFactor: 1.0, label: '情报有噪声，燕军会分波来攻', intelDelay: 2, strengthError: 0.35, falseReportPerTenDays: 0.5, scoutEfficiency: 1.0, enemyIntelQuality: 1.0, feintBreakChance: 0.2, decisionSeconds: 100, supplyFactor: 1.0, defaultQuality: 0.65 },
  hard: { id: 'hard', name: '困难', scoreFactor: 1, label: '假报增多，燕军攻城更急', intelDelay: 3, strengthError: 0.5, falseReportPerTenDays: 1.2, scoutEfficiency: 0.8, enemyIntelQuality: 1.2, feintBreakChance: 0.4, decisionSeconds: 80, supplyFactor: 1.1, defaultQuality: 0.35 },
  hell: { id: 'hell', name: '地狱', scoreFactor: 1, label: '情报含混，燕军昼夜不休', intelDelay: 4, strengthError: 0.65, falseReportPerTenDays: 2, scoutEfficiency: 0.65, enemyIntelQuality: 1.4, feintBreakChance: 0.6, decisionSeconds: 60, supplyFactor: 1.25, defaultQuality: 0.1 },
}

// 地形只作渲染：汴水、睢水两条水道与芒砀山、淮水一线，勾出「城在水陆之间、后路在东」的格局。
const terrain: MapTerrain[] = [
  { kind: 'river', name: '汴水', points: [[170, 150], [300, 130], [380, 170], [430, 260], [470, 330]], weight: 2 },
  { kind: 'river', name: '睢水', points: [[330, 200], [400, 290], [470, 336], [540, 420], [620, 380]], weight: 2 },
  { kind: 'river', name: '淮水', points: [[600, 400], [650, 440], [700, 490], [740, 430]], weight: 3 },
  { kind: 'ridge', name: '芒砀山', points: [[420, 140], [480, 160], [540, 150]], weight: 2 },
  { kind: 'ridge', name: '谯亳丘陵', points: [[400, 440], [440, 470], [390, 500]], weight: 1 },
]

export const suiyangCampaign: OpsCampaign = {
  meta: {
    id: 'suiyang-757',
    title: '睢阳之战',
    subtitle: '安史之乱 · 至德二载（757）',
    era: '唐 · 安史之乱',
    premise: '睢阳当江淮门户，守军数千对抗十余万叛军；粮尽援绝，城破则江淮不保。',
    dateLabel: '至德二载 · 睢阳被围',
    startLabel: '第一日',
    playerRole: '睢阳守将（军前视角，不具名）',
    background:
      '安史之乱起兵两年，两京相继失守，江淮财赋成为朝廷仅存的根本。汴州以南，睢阳扼住漕运通道：此城一失，燕军即可南下临淮、扬州，江淮不复为唐有。守军不过数千，自汴州南下的燕军号称十余万，围城之势既成，外援又在观望。守土者能做的，只有据城、拖时、保住江淮。',
    objective: '守住睢阳，或至少拖到江淮财赋转运完成；城可以失，江淮不能失。',
    infoTip: '燕军分波而来，兵力不在一日之间到齐；城中存粮按日消耗，围城日子越久，粮尽越快。临淮援军受制于人，未必能动。',
    dossier: [
      { title: '安史之乱与江淮', text: '至德二载（757），唐廷两京未复，淮河以南成为财赋与漕运的根本。燕军自汴州南下，意在切断江淮转输，睢阳正当其道。' },
      { title: '睢阳地理', text: '睢阳（今商丘一带）居汴水、睢水之间，陆路南通亳州、谯郡，东经临淮通江淮诸州，城郭坚固，是淮西的门户。' },
      { title: '张巡许远', text: '张巡自宁陵入睢阳，与许远合兵，分陴而守；士卒不过数千，昼夜不解甲，屡挫燕军攻城之势。' },
      { title: '粮尽', text: '围城既久，城中积储日蹙，粮道久绝，士卒渐有饥色，城守渐不能支。' },
      { title: '南霁云求援', text: '城危之际，南霁云率轻骑突围，亲赴临淮请师，临淮诸将观望不发；围城之危，于是无可解。' },
      { title: '城陷与战略意义', text: '睢阳最终陷落，守军余众突围南走。此城坚守数月，牵制燕军南下之众，江淮财赋得以继续北输，唐廷赖以支撑东南半壁。' },
      { title: '数字与分歧', text: '守军兵力有「数千」与「六千八百」等不同记载；围城燕军有「十余万」「十二万」诸说；围城月数亦有十个月与数月之争。游戏内作写意压缩。' },
    ],
    disclaimer: '本作以《旧唐书》《新唐书》《资治通鉴》等公开史料为背景进行写意改编：地图、兵力、时间线均经游戏化处理；指挥层以职务代称，史料中确需指认的守将与敌将保留姓名；数字与日期存在考据分歧，不代表严格战史。',
  },
  playerFaction: 'tang',
  enemyFactions: ['yan'],
  factions: {
    tang: { name: '唐', color: '#3a7a5a', short: '唐' },
    yan: { name: '燕', color: '#8a3b3b', short: '燕' },
  },
  mapWidth: 860,
  mapHeight: 660,
  terrain,
  cities,
  roads,
  armies,
  decisions,
  difficulty,
  balance: {
    battleIntensity: 0.8,
    ambushMultiplier: 1.45,
    routTroopRatio: 0.5,
    routMorale: 20,
    supplyFactor: 1,
    maxFoodDays: 16,
    resupplyDays: 2,
    siegeGarrisonLoss: 0.0012,
    siegeGrainLoss: 0.25,
    desertionPerDay: 0.01,
    attackerLossCap: 0.045,
    defenderLossCap: 0.02,
  },
  weather: [
    { id: 'clear', label: '晴' },
    { id: 'rain', label: '雨' },
    { id: 'fog', label: '雾' },
  ],
  rulesId: 'suiyang-757',
}
