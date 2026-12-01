import type {
  MapTerrain, OpsArmyDef, OpsCampaign, OpsCityDef, OpsRoadDef, DecisionNodeDef, Difficulty, DifficultyId,
} from '@aiwar/sim'

// 城邑 16 座照 docs/09 §3.3 的坐标表铺设。其中大凌河、小凌河、杏山、塔山、连山、中后所、前屯
// 七处按 §2.3「任意两城间距 ≥ 55」做了 5–15 像素的微调：原表里小凌河—松山（50）、松山—杏山（54）、
// 塔山—连山（46）、中后所—前屯（51）四对不足下界，UI 会叠字。其余九座坐标原样照抄。
const cities: OpsCityDef[] = [
  { id: 'shenyang', name: '沈阳', x: 165, y: 165, owner: 'houjin', kind: 'capital', terrain: 'plain', garrison: 30000, wall: 2.4, grain: 90 },
  { id: 'liaoyang', name: '辽阳', x: 230, y: 215, owner: 'houjin', kind: 'city', terrain: 'plain', garrison: 12000, wall: 2.0, grain: 45 },
  { id: 'niuzhuang', name: '牛庄', x: 250, y: 290, owner: 'houjin', kind: 'city', terrain: 'plain', garrison: 6000, wall: 1.6, grain: 20 },
  { id: 'guangning', name: '广宁', x: 330, y: 215, owner: 'houjin', kind: 'city', terrain: 'plain', garrison: 8000, wall: 1.8, grain: 30 },
  { id: 'dalinghe', name: '大凌河', x: 425, y: 235, owner: 'ming', kind: 'fort', terrain: 'plain', garrison: 5000, wall: 1.9, grain: 18 },
  { id: 'xiaolinghe', name: '小凌河', x: 475, y: 260, owner: 'ming', kind: 'fort', terrain: 'plain', garrison: 4000, wall: 1.7, grain: 14 },
  { id: 'songshan', name: '松山', x: 510, y: 310, owner: 'ming', kind: 'fort', terrain: 'mountain', garrison: 6000, wall: 2.0, grain: 22 },
  { id: 'xingshan', name: '杏山', x: 560, y: 345, owner: 'ming', kind: 'city', terrain: 'mountain', garrison: 4000, wall: 1.7, grain: 15 },
  { id: 'tashan', name: '塔山', x: 605, y: 390, owner: 'ming', kind: 'fort', terrain: 'plain', garrison: 3000, wall: 1.6, grain: 10 },
  { id: 'lianshan', name: '连山', x: 655, y: 425, owner: 'ming', kind: 'city', terrain: 'plain', garrison: 3000, wall: 1.6, grain: 10 },
  { id: 'ningyuan', name: '宁远', x: 660, y: 300, owner: 'ming', kind: 'capital', terrain: 'plain', garrison: 18000, wall: 2.8, grain: 60 },
  { id: 'juehuadao', name: '觉华岛', x: 730, y: 360, owner: 'ming', kind: 'port', terrain: 'water', garrison: 3000, wall: 1.2, grain: 80 },
  { id: 'zhonghousuo', name: '中后所', x: 710, y: 430, owner: 'ming', kind: 'fort', terrain: 'plain', garrison: 2500, wall: 1.6, grain: 8 },
  { id: 'qiantun', name: '前屯', x: 680, y: 490, owner: 'ming', kind: 'city', terrain: 'plain', garrison: 3000, wall: 1.7, grain: 12 },
  { id: 'shanhaiguan', name: '山海关', x: 620, y: 540, owner: 'ming', kind: 'capital', terrain: 'mountain', garrison: 20000, wall: 2.8, grain: 90 },
  { id: 'youtun', name: '右屯', x: 520, y: 190, owner: 'ming', kind: 'port', terrain: 'plain', garrison: 2000, wall: 1.4, grain: 40 },
]

// 24 条道路。主线是沈阳→辽阳→牛庄→广宁→大凌河→小凌河→松山→杏山→塔山→连山→宁远，
// 广宁到宁远合计 9 天（后金汗自广宁发兵，第 10 日抵城下），与档案里「正月十四日薄城」的行程相合。
// 宁远→觉华岛、觉华岛→中后所为水路，只有 naval 部队能走；山海关一路是宁远的后路，5 天。
const roads: OpsRoadDef[] = [
  { id: 'n1', from: 'shenyang', to: 'liaoyang', days: 2, kind: 'road', name: '辽沈官道' },
  { id: 'n2', from: 'liaoyang', to: 'niuzhuang', days: 1, kind: 'road' },
  { id: 'n3', from: 'niuzhuang', to: 'guangning', days: 1, kind: 'road' },
  { id: 'n4', from: 'guangning', to: 'dalinghe', days: 2, kind: 'road', name: '辽西官道' },
  { id: 'n5', from: 'dalinghe', to: 'xiaolinghe', days: 1, kind: 'road' },
  { id: 'n6', from: 'xiaolinghe', to: 'songshan', days: 1, kind: 'road' },
  { id: 'n7', from: 'songshan', to: 'xingshan', days: 1, kind: 'road' },
  { id: 'n8', from: 'xingshan', to: 'tashan', days: 1, kind: 'road' },
  { id: 'n9', from: 'tashan', to: 'lianshan', days: 1, kind: 'road' },
  { id: 'n10', from: 'lianshan', to: 'ningyuan', days: 2, kind: 'road', name: '宁远道' },
  { id: 'n11', from: 'ningyuan', to: 'juehuadao', days: 1, kind: 'water', name: '宁远海道' },
  { id: 'n12', from: 'ningyuan', to: 'zhonghousuo', days: 2, kind: 'road' },
  { id: 'n13', from: 'zhonghousuo', to: 'qiantun', days: 1, kind: 'road' },
  { id: 'n14', from: 'qiantun', to: 'shanhaiguan', days: 2, kind: 'road', name: '关前道' },
  { id: 'n15', from: 'youtun', to: 'guangning', days: 2, kind: 'road' },
  { id: 'n16', from: 'youtun', to: 'dalinghe', days: 2, kind: 'road' },
  { id: 'n17', from: 'ningyuan', to: 'songshan', days: 4, kind: 'road', name: '宁锦间道' },
  { id: 'n18', from: 'ningyuan', to: 'xingshan', days: 3, kind: 'road' },
  { id: 'n19', from: 'ningyuan', to: 'shanhaiguan', days: 5, kind: 'road', name: '关宁后路' },
  { id: 'n20', from: 'juehuadao', to: 'zhonghousuo', days: 2, kind: 'water', name: '觉华海道' },
  { id: 'n21', from: 'xiaolinghe', to: 'youtun', days: 3, kind: 'road' },
  { id: 'n22', from: 'tashan', to: 'songshan', days: 3, kind: 'road' },
  { id: 'n23', from: 'lianshan', to: 'zhonghousuo', days: 3, kind: 'road' },
  { id: 'n24', from: 'shenyang', to: 'guangning', days: 5, kind: 'road', name: '辽西直道' },
]

// 兵力：明 6 支 4.2 万，后金 5 支 8 万，总比约 0.53——史实里以少打多，靠城防、炮位与时限补，
// 不给后金降智（后金 8 万是按「实到一线约八万」取的约数，另有 2 万守各城不入野战）。
const armies: OpsArmyDef[] = [
  { id: 'ming-ningyuan', name: '宁远守军', faction: 'ming', commander: '宁前道', troops: 19000, type: 'infantry', morale: 78, fatigue: 8, training: 1.05, foodDays: 24, city: 'ningyuan', stealth: 0.15 },
  { id: 'ming-cannon', name: '红夷炮队', faction: 'ming', commander: '炮营把总', troops: 2500, type: 'mixed', morale: 80, fatigue: 5, training: 1.2, foodDays: 24, city: 'ningyuan', stealth: 0.1 },
  { id: 'ming-juehua', name: '觉华岛水师', faction: 'ming', commander: '觉华守将', troops: 3000, type: 'fleet', morale: 72, fatigue: 6, training: 1.0, foodDays: 20, city: 'juehuadao', stealth: 0.3, naval: true },
  { id: 'ming-dalinghe', name: '大凌河守军', faction: 'ming', commander: '大凌河守备', troops: 5000, type: 'infantry', morale: 70, fatigue: 10, training: 0.98, foodDays: 18, city: 'dalinghe', stealth: 0.2 },
  { id: 'ming-shanhai', name: '山海关援军', faction: 'ming', commander: '山海总兵', troops: 10500, type: 'infantry', morale: 74, fatigue: 6, training: 1.0, foodDays: 22, city: 'shanhaiguan', stealth: 0.2 },
  { id: 'ming-qiantun', name: '前屯守军', faction: 'ming', commander: '前屯守备', troops: 2000, type: 'infantry', morale: 68, fatigue: 8, training: 0.95, foodDays: 16, city: 'qiantun', stealth: 0.2 },
  { id: 'hj-khan', name: '后金汗本旗', faction: 'houjin', commander: '后金汗', troops: 30000, type: 'mixed', morale: 82, fatigue: 8, training: 1.08, foodDays: 22, city: 'guangning', stealth: 0.1 },
  { id: 'hj-white', name: '两白旗', faction: 'houjin', commander: '白旗固山', troops: 19000, type: 'infantry', morale: 78, fatigue: 8, training: 1.02, foodDays: 20, city: 'niuzhuang', stealth: 0.1 },
  { id: 'hj-yellow', name: '两黄旗', faction: 'houjin', commander: '黄旗固山', troops: 14000, type: 'cavalry', morale: 80, fatigue: 6, training: 1.05, foodDays: 20, city: 'liaoyang', stealth: 0.15 },
  { id: 'hj-cav', name: '骑兵前锋', faction: 'houjin', commander: '前锋统领', troops: 10000, type: 'cavalry', morale: 76, fatigue: 10, training: 1.0, foodDays: 18, city: 'guangning', stealth: 0.2 },
  { id: 'hj-siege', name: '攻城兵', faction: 'houjin', commander: '攻城固山', troops: 7000, type: 'infantry', morale: 70, fatigue: 6, training: 0.92, foodDays: 18, city: 'guangning', stealth: 0.1 },
]

// d1—d7 按 docs/09 §3.3 的题面写，史实项均标 recommended。每个选项都要在盘面上留下痕迹：
// 旗标、变量、城邑、部队或军令——避免决策页出现四个一模一样的按钮。
const decisions: DecisionNodeDef[] = [
  {
    id: 'd1', title: '坚壁清野', prompt: '后金兵锋已及广宁，右屯积储与城外民舍皆在敌前。宁远当如何处置？',
    options: [
      { id: 'opt1', label: '焚右屯积储，迁民入宁远', desc: '粮不入敌手，城中也多几日口粮与丁壮。', hint: '历史选择。', recommended: true },
      { id: 'opt2', label: '分兵守右屯', desc: '保住粮储，却在敌前分掉宁远的守军。', hint: '分兵。' },
      { id: 'opt3', label: '尽撤入山海关，弃宁远', desc: '保存兵力，但关外从此无城可守。', hint: '弃城。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd2', title: '大凌河方向', prompt: '大凌河、小凌河两城的守军尚在城外，后金前锋已过牛庄。他们的兵怎么办？',
    options: [
      { id: 'opt1', label: '弃大凌河，收其兵入宁远', desc: '城不必守，人要用在宁远城头。', hint: '历史选择。', recommended: true },
      { id: 'opt2', label: '令其死守大凌河', desc: '拖住后金一日是一日，五千人可能回不来。', hint: '弃子。' },
      { id: 'opt3', label: '调其退守山海关', desc: '兵保住了，宁远却没多出一个人。', hint: '保守。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd3', title: '炮位如何摆', prompt: '红夷大炮十一门，射程可及城下数里。炮位摆在何处？',
    options: [
      { id: 'opt1', label: '城头四角各置炮位', desc: '射界交叉，炮身有墙可护，久战不坏。', hint: '历史选择。', recommended: true },
      { id: 'opt2', label: '列炮于城墙外', desc: '射界更开阔，首日杀伤更重，但炮位无遮护。', hint: '猛而险。' },
      { id: 'opt3', label: '留一半作预备', desc: '备炮于城内，不敢一次用尽，火力只得六成。', hint: '保守。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd4', title: '后金薄城', prompt: '后金军连营于城下，攻具渐集。今日之战，如何应对？',
    options: [
      { id: 'opt1', label: '凭城固守，炮石交下', desc: '不出城，以城墙与炮火消磨敌军。', hint: '历史选择。', recommended: true },
      { id: 'opt2', label: '开城逆击其先头', desc: '趁其攻城队形未整打出去，野战不是我军之长。', hint: '冒险。' },
      { id: 'opt3', label: '夜遣死士袭其营', desc: '扰其后营，折其锐气，但夜战易乱。', hint: '奇兵。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd5', title: '觉华岛告急', prompt: '海面结冰，后金可踏冰至觉华岛。岛上粮储与三千水师，救是不救？',
    options: [
      { id: 'opt1', label: '不救，守城为要', desc: '兵分则城薄，粮储只能听天由命。', hint: '历史选择。', recommended: true },
      { id: 'opt2', label: '分水师救岛', desc: '救回粮储与船，但宁远城头少一支人。', hint: '分兵。' },
      { id: 'opt3', label: '令其凿冰自守', desc: '凿开冰面阻敌，可缓两日，终究孤悬。', hint: '拖延。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd6', title: '山海关援军', prompt: '山海关尚有守军万余。是催其来援，还是另作打算？',
    options: [
      { id: 'opt1', label: '急催山海援军出关', desc: '文书日三四发，援军却要过中后所、前屯。', hint: '历史选择。', recommended: true },
      { id: 'opt2', label: '不催，专守宁远', desc: '不指望援军，山海关自守。', hint: '自立。' },
      { id: 'opt3', label: '遣使请饷请械', desc: '粮械比援军更实在，但远水难救近火。', hint: '后勤。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd7', title: '战后处置', prompt: '后金军已退。宁远城堞多坏，炮位有损，军民疲惫。此后当如何？',
    options: [
      { id: 'opt1', label: '修城练兵，增置炮位', desc: '把这一战的工事补回来，关宁防线才立得住。', hint: '历史选择。', recommended: true },
      { id: 'opt2', label: '遣兵追击后金后队', desc: '扩大战果，但出城野战是敌军所长。', hint: '冒险。' },
      { id: 'opt3', label: '上疏请罪，自请处分', desc: '把「擅守孤城」的干系先卸一卸，军中士气难免受影响。', hint: '保身。' },
    ],
    defaultOption: 'opt1',
  },
]

// 四档难度的差别只体现在情报与决策窗口，scoreFactor 一律 1.0（docs/09 §2.7）。
const difficulty: Record<DifficultyId, Difficulty> = {
  hist: { id: 'hist', name: '史实', scoreFactor: 1, label: '情报较准，敌军调度较慢', intelDelay: 1, strengthError: 0.2, falseReportPerTenDays: 0, scoutEfficiency: 1.3, enemyIntelQuality: 0.8, feintBreakChance: 0.05, decisionSeconds: 120, supplyFactor: 0.9, defaultQuality: 0.9 },
  normal: { id: 'normal', name: '普通', scoreFactor: 1, label: '情报有噪声，敌军会试攻', intelDelay: 2, strengthError: 0.35, falseReportPerTenDays: 0.5, scoutEfficiency: 1.0, enemyIntelQuality: 1.0, feintBreakChance: 0.2, decisionSeconds: 100, supplyFactor: 1.0, defaultQuality: 0.65 },
  hard: { id: 'hard', name: '困难', scoreFactor: 1, label: '假报增多，敌军攻城更急', intelDelay: 3, strengthError: 0.5, falseReportPerTenDays: 1.2, scoutEfficiency: 0.8, enemyIntelQuality: 1.2, feintBreakChance: 0.4, decisionSeconds: 80, supplyFactor: 1.1, defaultQuality: 0.35 },
  hell: { id: 'hell', name: '地狱', scoreFactor: 1, label: '情报含混，敌军不肯轻退', intelDelay: 4, strengthError: 0.65, falseReportPerTenDays: 2, scoutEfficiency: 0.65, enemyIntelQuality: 1.4, feintBreakChance: 0.6, decisionSeconds: 60, supplyFactor: 1.25, defaultQuality: 0.1 },
}

// 纯渲染用的地形：辽河、大凌河、小凌河、松岭、渤海湾、山海关。
const terrain: MapTerrain[] = [
  { kind: 'river', name: '辽河', points: [[300, 100], [285, 170], [262, 240], [238, 320], [250, 410], [270, 500]], weight: 2 },
  { kind: 'river', name: '大凌河', points: [[405, 150], [418, 220], [432, 290], [452, 360], [470, 430]], weight: 2 },
  { kind: 'river', name: '小凌河', points: [[495, 200], [508, 260], [520, 320], [540, 380], [560, 440]], weight: 1 },
  { kind: 'ridge', name: '松岭', points: [[470, 160], [520, 230], [555, 300], [580, 370], [600, 430]], weight: 2 },
  { kind: 'ridge', name: '医巫闾山', points: [[340, 110], [370, 165], [405, 215]], weight: 1 },
  { kind: 'coast', name: '渤海', points: [[690, 330], [780, 300], [780, 520], [690, 520], [660, 460]], weight: 2 },
  { kind: 'lake', name: '觉华海面', points: [[705, 335], [765, 330], [770, 420], [710, 430]], weight: 1 },
  { kind: 'pass', name: '山海关', points: [[600, 555], [645, 570]], weight: 1 },
]

export const ningyuanCampaign: OpsCampaign = {
  meta: {
    id: 'ningyuan-1626',
    title: '宁远之战',
    subtitle: '关宁防线 · 天启六年（1626）',
    era: '明末',
    premise: '后金汗率大军西渡辽河，辽东诸城望风而下，宁远孤城当其锋。',
    dateLabel: '天启六年正月 · 后金西征',
    startLabel: '第一日',
    playerRole: '宁前道（宁远守将视角，不具名）',
    background:
      '天启六年正月，后金汗统兵西渡辽河。广宁既失，关外明军尽弃城堡，锦州、大凌河、小凌河、右屯诸处相继不守，山海关外只余宁远一座孤城。宁前道力主不撤，督军民筑城、置红夷大炮、清野清储，以待敌至。后金军连营城下，攻具尽出而不能克；海面结冰之后，觉华岛的粮储亦被袭破。此役之后，后金汗退兵，关宁防线由此立住。',
    objective: '守住宁远城，挫后金军锋；觉华岛粮储与山海关援军决定你能撑多久。',
    infoTip: '宁远是孤城，敌军野战远强于我军；守城靠城墙、炮位与天气。炮位每天都会损耗，觉华岛海面结冰后水师便不能再走。',
    dossier: [
      { title: '辽东危局', text: '广宁失守之后，明军尽弃关外城堡，军民退入山海关。宁远成了关外最后一座据点，其存亡直接决定山海关能不能守住。' },
      { title: '宁远筑城', text: '宁远城在旧城基础上加高加厚，城墙以砖石包砌，四角设敌台，城头可置西洋大炮。' },
      { title: '红夷大炮', text: '自海路运来的红夷大炮，射程远、声威大，是明军在野战中唯一能与后金骑兵抗衡的器械，也是宁远守城的核心。' },
      { title: '觉华岛', text: '觉华岛在宁远以东海中，是明军的粮储屯所，囤积粮料与器械。冬季海面结冰，步骑可踏冰而至，水师的舟楫优势随之尽失。' },
      { title: '后金攻守', text: '后金长于野战与骑射，不擅攻坚；攻城器械、云梯与火炮都有限，攻城只能靠强攻与蚁附，伤亡远高于野战。' },
      { title: '汗伤退兵', text: '史载后金汗在宁远城下为炮火所伤，不久退兵，数月后卒。此事诸书记载不一，有「中炮重伤」与「因病退兵」两说。' },
      { title: '数字与分歧', text: '后金兵力有五六万、十三万等说；明军守城兵力有万余、两万等说；红夷大炮门数亦有十门、十一门之异。游戏内取约数作写意处理。' },
      { title: '善后', text: '宁远既守，明廷始议守关外，关宁防线渐次成形；觉华岛粮储的损失则长期未能补足。' },
    ],
    disclaimer: '本作以《明史》《明熹宗实录》《清太祖实录》等公开史料为背景进行写意改编：地图、兵力、时间线均经游戏化处理；指挥层以职务代称，史料确有指认的仅保留「后金汗」等称谓；数字与日期存在考据分歧，不代表严格战史。',
  },
  terrain,
  playerFaction: 'ming',
  enemyFactions: ['houjin'],
  factions: {
    ming: { name: '明', color: '#3a5f8a', short: '明' },
    houjin: { name: '后金', color: '#8a6430', short: '金' },
  },
  mapWidth: 800,
  mapHeight: 700,
  cities,
  roads,
  armies,
  decisions,
  difficulty,
  balance: {
    battleIntensity: 0.92,
    ambushMultiplier: 1.45,
    routTroopRatio: 0.55,
    routMorale: 25,
    supplyFactor: 1,
    maxFoodDays: 22,
    resupplyDays: 3,
    siegeGarrisonLoss: 0.02,
    siegeGrainLoss: 1,
    desertionPerDay: 0.008,
    attackerLossCap: 0.1,
    defenderLossCap: 0.11,
  },
  weather: [
    { id: 'clear', label: '晴' },
    { id: 'snow', label: '雪' },
    { id: 'fog', label: '雾' },
  ],
  rulesId: 'ningyuan-1626',
}
