import type { OpsCampaign, OpsCityDef, OpsRoadDef, OpsArmyDef, DecisionNodeDef, Difficulty, DifficultyId } from '@aiwar/sim'

// 孟良崮战役（1947 年 5 月）的地图与编制。
//
// 坐标按方案第 3.5 节的十六城表落位，只把蛤蟆崮从 (440,380) 挪到 (460,390)：
// 原坐标与蒙阴 (400,400) 相距不足 45，UI 的自动缩放与标签避让会叠字；
// 挪过之后它与蒙阴相距 61、与孟良崮 71、与垛庄 67，全部过 55 的下限。
//
// 道路 26 条。16 条照方案原表，另 10 条补在「六纵自界湖插垛庄」「八纵自蒙阴取蛤蟆崮」
// 「一纵自坦埠上孟良崮」这三条史实行军线上，以及临沂方向的援军走廊上；
// 每一条的天数都按里程折算（约 45—60 像素一日），没有为任何一方开近路。
const cities: OpsCityDef[] = [
  { id: 'menglianggu', name: '孟良崮', x: 470, y: 320, owner: 'kmt', kind: 'fort', terrain: 'mountain', garrison: 26000, wall: 2.2, grain: 8 },
  { id: 'tanbu', name: '坦埠', x: 430, y: 230, owner: 'pla', kind: 'city', terrain: 'mountain', garrison: 8000, wall: 1.8, grain: 25 },
  { id: 'duozhuang', name: '垛庄', x: 520, y: 360, owner: 'kmt', kind: 'fort', terrain: 'mountain', garrison: 6000, wall: 1.9, grain: 12 },
  { id: 'tianmashan', name: '天马山', x: 545, y: 300, owner: 'kmt', kind: 'fort', terrain: 'mountain', garrison: 5000, wall: 1.8, grain: 8 },
  { id: 'hama', name: '蛤蟆崮', x: 460, y: 390, owner: 'kmt', kind: 'fort', terrain: 'mountain', garrison: 3000, wall: 1.6, grain: 5 },
  { id: 'jiehu', name: '界湖', x: 380, y: 300, owner: 'pla', kind: 'city', terrain: 'plain', garrison: 5000, wall: 1.6, grain: 18 },
  { id: 'yishui', name: '沂水', x: 560, y: 220, owner: 'pla', kind: 'city', terrain: 'river', garrison: 7000, wall: 1.8, grain: 26 },
  { id: 'mengyin', name: '蒙阴', x: 400, y: 400, owner: 'pla', kind: 'city', terrain: 'mountain', garrison: 6000, wall: 1.7, grain: 20 },
  { id: 'feixian', name: '费县', x: 450, y: 470, owner: 'pla', kind: 'city', terrain: 'mountain', garrison: 5000, wall: 1.7, grain: 16 },
  { id: 'linyi', name: '临沂', x: 600, y: 450, owner: 'kmt', kind: 'capital', terrain: 'plain', garrison: 18000, wall: 2.3, grain: 50 },
  { id: 'laiwu', name: '莱芜', x: 520, y: 140, owner: 'pla', kind: 'city', terrain: 'mountain', garrison: 6000, wall: 1.7, grain: 22 },
  { id: 'xintai', name: '新泰', x: 440, y: 110, owner: 'pla', kind: 'city', terrain: 'plain', garrison: 5000, wall: 1.6, grain: 18 },
  { id: 'yiyuan', name: '沂源', x: 480, y: 260, owner: 'pla', kind: 'fort', terrain: 'mountain', garrison: 4000, wall: 1.7, grain: 12 },
  { id: 'ju', name: '莒县', x: 640, y: 330, owner: 'pla', kind: 'city', terrain: 'plain', garrison: 4000, wall: 1.6, grain: 14 },
  { id: 'juxian', name: '莒南', x: 650, y: 400, owner: 'kmt', kind: 'city', terrain: 'plain', garrison: 5000, wall: 1.6, grain: 16 },
  { id: 'boshan', name: '博山', x: 560, y: 90, owner: 'pla', kind: 'city', terrain: 'mountain', garrison: 5000, wall: 1.7, grain: 18 },
]

const roads: OpsRoadDef[] = [
  // 方案原表 16 条
  { id: 'm1', from: 'menglianggu', to: 'duozhuang', days: 1, kind: 'mountain', name: '垛庄道' },
  { id: 'm2', from: 'menglianggu', to: 'tanbu', days: 2, kind: 'mountain' },
  { id: 'm3', from: 'menglianggu', to: 'tianmashan', days: 1, kind: 'mountain' },
  { id: 'm4', from: 'menglianggu', to: 'hama', days: 1, kind: 'mountain' },
  { id: 'm5', from: 'tanbu', to: 'jiehu', days: 2, kind: 'road' },
  { id: 'm6', from: 'tanbu', to: 'yishui', days: 3, kind: 'road' },
  { id: 'm7', from: 'duozhuang', to: 'linyi', days: 2, kind: 'road' },
  { id: 'm8', from: 'tianmashan', to: 'linyi', days: 2, kind: 'road' },
  { id: 'm9', from: 'jiehu', to: 'mengyin', days: 2, kind: 'road' },
  { id: 'm10', from: 'mengyin', to: 'feixian', days: 2, kind: 'road' },
  { id: 'm11', from: 'laiwu', to: 'xintai', days: 1, kind: 'road' },
  { id: 'm12', from: 'xintai', to: 'tanbu', days: 2, kind: 'road' },
  { id: 'm13', from: 'yishui', to: 'ju', days: 2, kind: 'road' },
  { id: 'm14', from: 'linyi', to: 'juxian', days: 1, kind: 'road' },
  { id: 'm15', from: 'boshan', to: 'laiwu', days: 2, kind: 'mountain' },
  { id: 'm16', from: 'yiyuan', to: 'tanbu', days: 2, kind: 'road' },
  // 史实三条行军线
  { id: 'm17', from: 'jiehu', to: 'duozhuang', days: 2, kind: 'mountain', name: '六纵插垛庄道' },
  { id: 'm18', from: 'tanbu', to: 'hama', days: 2, kind: 'mountain' },
  { id: 'm19', from: 'mengyin', to: 'hama', days: 2, kind: 'mountain' },
  // 侧翼与后方
  { id: 'm20', from: 'feixian', to: 'linyi', days: 3, kind: 'road' },
  { id: 'm21', from: 'mengyin', to: 'tanbu', days: 3, kind: 'road' },
  { id: 'm22', from: 'ju', to: 'juxian', days: 2, kind: 'road' },
  { id: 'm23', from: 'boshan', to: 'xintai', days: 3, kind: 'road' },
  { id: 'm24', from: 'laiwu', to: 'yishui', days: 2, kind: 'road' },
  { id: 'm25', from: 'juxian', to: 'duozhuang', days: 3, kind: 'road', name: '东路援军走廊' },
  { id: 'm26', from: 'jiehu', to: 'hama', days: 2, kind: 'mountain' },
]

// 我方 8 支、敌 8 支。兵力按方案原表，总数我方约 21.5 万、敌野战部队约 20 万，
// 双方比 1.08，落在 0.5—1.6 之间；另有城防守备不计入机动兵力。
// 番号一律用中性写法：我军用纵队，敌方用「整编第 74 师」「第 7 军」这类编制名。
const armies: OpsArmyDef[] = [
  { id: 'pla-1', name: '第一纵队', faction: 'pla', commander: '第一纵队部', troops: 35000, type: 'infantry', morale: 80, fatigue: 10, training: 1.1, foodDays: 22, city: 'tanbu', stealth: 0.35 },
  { id: 'pla-4', name: '第四纵队', faction: 'pla', commander: '第四纵队部', troops: 30000, type: 'infantry', morale: 81, fatigue: 10, training: 1.15, foodDays: 22, city: 'tanbu', stealth: 0.3 },
  { id: 'pla-6', name: '第六纵队', faction: 'pla', commander: '第六纵队部', troops: 30000, type: 'infantry', morale: 80, fatigue: 12, training: 1.1, foodDays: 20, city: 'jiehu', stealth: 0.4 },
  { id: 'pla-8', name: '第八纵队', faction: 'pla', commander: '第八纵队部', troops: 35000, type: 'infantry', morale: 79, fatigue: 12, training: 1.05, foodDays: 20, city: 'mengyin', stealth: 0.35 },
  { id: 'pla-9', name: '第九纵队', faction: 'pla', commander: '第九纵队部', troops: 30000, type: 'infantry', morale: 80, fatigue: 13, training: 1.1, foodDays: 20, city: 'yishui', stealth: 0.3 },
  { id: 'pla-spec', name: '特种兵纵队', faction: 'pla', commander: '特纵指挥部', troops: 15000, type: 'mixed', morale: 82, fatigue: 8, training: 1.15, foodDays: 20, city: 'yishui', stealth: 0.2 },
  { id: 'pla-local', name: '地方部队', faction: 'pla', commander: '军区前指', troops: 20000, type: 'infantry', morale: 74, fatigue: 6, training: 0.95, foodDays: 18, city: 'feixian', stealth: 0.45 },
  { id: 'pla-reserve', name: '预备队', faction: 'pla', commander: '野战军前指', troops: 20000, type: 'infantry', morale: 78, fatigue: 6, training: 1.0, foodDays: 18, city: 'yiyuan', stealth: 0.5 },
  { id: 'kmt-74', name: '整编第 74 师', faction: 'kmt', commander: '整编第 74 师部', troops: 32000, type: 'infantry', morale: 82, fatigue: 10, training: 1.28, foodDays: 16, city: 'menglianggu', stealth: 0.1 },
  { id: 'kmt-25', name: '整编第 25 师', faction: 'kmt', commander: '整编第 25 师部', troops: 25000, type: 'infantry', morale: 74, fatigue: 12, training: 1.05, foodDays: 18, city: 'tianmashan', stealth: 0.15 },
  { id: 'kmt-83', name: '整编第 83 师', faction: 'kmt', commander: '整编第 83 师部', troops: 25000, type: 'infantry', morale: 68, fatigue: 12, training: 1.0, foodDays: 18, city: 'linyi', stealth: 0.2 },
  { id: 'kmt-11', name: '整编第 11 师', faction: 'kmt', commander: '整编第 11 师部', troops: 28000, type: 'mixed', morale: 76, fatigue: 10, training: 1.15, foodDays: 20, city: 'linyi', stealth: 0.2 },
  { id: 'kmt-65', name: '整编第 65 师', faction: 'kmt', commander: '整编第 65 师部', troops: 24000, type: 'infantry', morale: 66, fatigue: 12, training: 0.98, foodDays: 16, city: 'juxian', stealth: 0.2 },
  { id: 'kmt-7', name: '第 7 军', faction: 'kmt', commander: '第 7 军军部', troops: 26000, type: 'infantry', morale: 68, fatigue: 10, training: 1.0, foodDays: 18, city: 'linyi', stealth: 0.15 },
  { id: 'kmt-48', name: '整编第 48 师', faction: 'kmt', commander: '整编第 48 师部', troops: 24000, type: 'mixed', morale: 66, fatigue: 12, training: 0.98, foodDays: 16, city: 'linyi', stealth: 0.2 },
  { id: 'kmt-gar', name: '临沂守备部队', faction: 'kmt', commander: '临沂守备司令部', troops: 16000, type: 'infantry', morale: 60, fatigue: 8, training: 0.9, foodDays: 16, city: 'linyi', stealth: 0.1 },
]

const decisions: DecisionNodeDef[] = [
  {
    id: 'd1', title: '战役决心：先围 74 师，还是先打弱敌', prompt: '整编第 74 师突出于坦埠以南，与两翼友邻之间拉开了空隙。五个纵队是按原定方案收口，还是先挑弱的一路打？',
    options: [
      { id: 'opt1', label: '集中五个纵队，割裂两翼、围歼 74 师', desc: '主力全部压上，收口最快；代价是援军一动，阻援就只能靠地方部队。', hint: '历史上的选择。', recommended: true },
      { id: 'opt2', label: '先打较弱的整编第 25 师', desc: '先在弱处开刀，稳妥；74 师会趁机向临沂方向收缩。', hint: '避强击弱。' },
      { id: 'opt3', label: '先分兵阻援，主力待机', desc: '把援军挡在外围再动手，但战机一失，敌人密集靠拢就难割了。', hint: '求稳。' },
      { id: 'opt4', label: '后撤一步，诱敌深入', desc: '让敌人再前进一步，战线拉长、空隙更大；鲁中根据地要为此付出代价。', hint: '险着。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd2', title: '断退路：垛庄', prompt: '74 师后方的垛庄只有守备部队，其辎重与退路都在那里。六纵从界湖插过去要两天，抢不抢？',
    options: [
      { id: 'opt1', label: '六纵立即插垛庄，先断其退路', desc: '退路一断，74 师只能上山；六纵要单独走两天山路。', hint: '历史上的选择。', recommended: true },
      { id: 'opt2', label: '先合围，再回头断后', desc: '主力先收口更稳，但垛庄可能被敌人加固或撤走辎重。', hint: '次序之争。' },
      { id: 'opt3', label: '围三缺一，垛庄留口子', desc: '给敌人一条退路，免得它死守；但它真会顺着口子走。', hint: '欲擒故纵。' },
      { id: 'opt4', label: '只派地方部队袭扰其后方交通', desc: '不占垛庄，只破路、烧辎重；效果有限，且暴露意图。', hint: '轻兵袭扰。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd3', title: '主攻方向：崮顶还是侧翼', prompt: '74 师已收上孟良崮，山道窄、石多，重火器展不开。主攻往哪里下？',
    options: [
      { id: 'opt1', label: '以主力并力于崮下，正面仰攻孟良崮', desc: '几路纵队先并到崮下再一起往上压；多走一天路，换一个不被各个击破的正面。', hint: '历史上的选择。', recommended: true },
      { id: 'opt2', label: '先取天马山，断其东援', desc: '先摘掉它的侧翼支点，但天马山上有整编第 25 师，硬碰硬。', hint: '先打援。' },
      { id: 'opt3', label: '夜袭，趁暗接敌', desc: '夜间接近能少挨打，代价是部队疲劳、建制容易走散。', hint: '出奇。' },
      { id: 'opt4', label: '先以炮火压制，步兵再上', desc: '特纵的炮能压一阵，但炮弹不多、山上目标也看不清。', hint: '火力准备。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd4', title: '阻援：两头都要顾', prompt: '临沂方向的援军已经开始动了，整编第 25 师也在天马山一侧向前挤。围歼的兵要不要分出去？',
    options: [
      { id: 'opt1', label: '一纵抽一部与地方部队分守界湖、坦埠，迟滞援军', desc: '阻援线薄，但围歼的拳头不变；抽走的那一部就回不来了。', hint: '历史上的选择。', recommended: true },
      { id: 'opt2', label: '全力围歼，不管援军', desc: '拳头最硬，但援军一旦顶到崮下，围歼就变成两面受敌。', hint: '赌时间差。' },
      { id: 'opt3', label: '抽围歼兵力，先打援军', desc: '先把援军打疼，再回头收拾 74 师；山上那一坨会缓过气来。', hint: '先打援。' },
      { id: 'opt4', label: '主力转向临沂方向', desc: '直接去捅援军老巢，风险是包围圈自己先松了。', hint: '围魏。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd5', title: '山上断水断粮', prompt: '崮上没有水，74 师带上去的粮弹撑不了几天。是继续压缩，还是换一种打法？',
    options: [
      { id: 'opt1', label: '持续压缩，不给喘息', desc: '轮番往上压，敌人越缩越紧；我军伤亡与疲劳也跟着上去。', hint: '历史上的选择。', recommended: true },
      { id: 'opt2', label: '围而不打，待其自乱', desc: '省伤亡，但援军也在往前走，时间不一定站在我们这边。', hint: '熬。' },
      { id: 'opt3', label: '政治攻势，喊话瓦解', desc: '阵前喊话、送水送饭，能拉走一部分人；见效慢。', hint: '攻心。' },
      { id: 'opt4', label: '放开一条口子，诱其下山', desc: '让它在运动中被歼；也可能让它顺着口子跑掉。', hint: '欲擒故纵。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd6', title: '援军逼近：总攻还是先退', prompt: '外围的援军已进到一两天路程，山上的 74 师还在撑。这一拳什么时候打出去？',
    options: [
      { id: 'opt1', label: '总攻，先解决 74 师', desc: '各纵同时压上，抢在援军合拢之前解决山上；伤亡最大。', hint: '历史上的选择。', recommended: true },
      { id: 'opt2', label: '先退，等援军势衰再打', desc: '保存兵力，但一退就前功尽弃，74 师会与援军会合。', hint: '保守。' },
      { id: 'opt3', label: '分兵打援', desc: '抽两个纵队转身迎击援军，围歼的兵力随之变薄。', hint: '两线。' },
      { id: 'opt4', label: '收紧包围，等其自溃', desc: '把圈子再收小一圈，不给水不给粮；援军还有时间。', hint: '熬。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd7', title: '战后：走还是留', prompt: '山上的仗打完了，外围援军还在。部队往哪里去？',
    options: [
      { id: 'opt1', label: '转移休整，准备下一步', desc: '各纵分路撤出战区，补兵补弹；战果到此为止。', hint: '历史上的选择。', recommended: true },
      { id: 'opt2', label: '继续扩大战果，向临沂方向追击', desc: '趁势压向临沂，可能再抓一把；部队已很疲劳。', hint: '扩大战果。' },
      { id: 'opt3', label: '南下鲁南', desc: '转向南面，打乱敌人下一步部署；鲁中这边就顾不上了。', hint: '转兵。' },
      { id: 'opt4', label: '就地搜山，收容散兵', desc: '把山上的散兵与物资收拢干净，再从容撤走。', hint: '稳。' },
    ],
    defaultOption: 'opt1',
  },
]

// 四档难度只改情报与行为阈值，scoreFactor 一律 1.0（方案第 2.7 节）。
const difficulty: Record<DifficultyId, Difficulty> = {
  hist: { id: 'hist', name: '史实', scoreFactor: 1, label: '情报较准，援军动作较慢', intelDelay: 1, strengthError: 0.2, falseReportPerTenDays: 0, scoutEfficiency: 1.3, enemyIntelQuality: 0.8, feintBreakChance: 0.05, decisionSeconds: 120, supplyFactor: 0.9, defaultQuality: 0.9 },
  normal: { id: 'normal', name: '普通', scoreFactor: 1.0, label: '情报有噪声，援军会试探', intelDelay: 2, strengthError: 0.35, falseReportPerTenDays: 0.5, scoutEfficiency: 1.0, enemyIntelQuality: 1.0, feintBreakChance: 0.2, decisionSeconds: 100, supplyFactor: 1.0, defaultQuality: 0.65 },
  hard: { id: 'hard', name: '困难', scoreFactor: 1.0, label: '假报增多，援军推进更快', intelDelay: 3, strengthError: 0.5, falseReportPerTenDays: 1.2, scoutEfficiency: 0.8, enemyIntelQuality: 1.2, feintBreakChance: 0.4, decisionSeconds: 80, supplyFactor: 1.1, defaultQuality: 0.35 },
  hell: { id: 'hell', name: '地狱', scoreFactor: 1.0, label: '情报含混，多路援军压上', intelDelay: 4, strengthError: 0.65, falseReportPerTenDays: 2, scoutEfficiency: 0.65, enemyIntelQuality: 1.4, feintBreakChance: 0.6, decisionSeconds: 60, supplyFactor: 1.25, defaultQuality: 0.1 },
}

export const mengliangguCampaign: OpsCampaign = {
  meta: {
    id: 'menglianggu-1947',
    title: '孟良崮战役',
    subtitle: '山东战场 · 1947 年 5 月',
    era: '解放战争',
    premise: '国军重兵密集推进，整编第 74 师突出于坦埠以南；以五个纵队割裂其两翼，把它围在孟良崮上。',
    dateLabel: '1947 年 5 月 · 鲁中',
    startLabel: '第一日',
    playerRole: '华东野战军前线指挥员（野战军视角，不具名）',
    background:
      '1947 年春，国民党军在山东战场集中重兵，采取密集靠拢、逐步推进的办法，寻找华东野战军主力决战。野战军则以机动回旋、诱敌深入应对，等待其一路突出。5 月中旬，整编第 74 师自坦埠以南前出，与两翼拉开空隙，野战军即以五个纵队割裂其两翼，六纵插占垛庄断其退路，把它压在孟良崮一线。围歼与阻援同时进行，是这一仗最难的关节。',
    objective: '围歼整编第 74 师，同时挡住两翼增援；歼敌与阻援，两头都不能塌。',
    infoTip: '孟良崮是石山，无水无柴，被围的部队撑不了几天；但外围援军最近的只有一两天路程。围歼与阻援的兵力，只能从同一副牌里出。',
    dossier: [
      { title: '战略态势', text: '1947 年春，国民党军在山东战场集中约二十四个整编师（军），采取密集靠拢、齐头并进的办法寻找野战军主力；华东野战军在鲁中、鲁南之间大范围机动，等着其中一路突出。' },
      { title: '整编第 74 师', text: '整编第 74 师是国民党军五大主力之一，全师约三万二千人，装备好、训练足，此前在苏北、鲁南多次担任主攻。此次自坦埠以南前出，位置比两翼突出。' },
      { title: '坦埠与垛庄', text: '坦埠是野战军前指所在，垛庄在孟良崮西南，是 74 师的后方补给点与退路。六纵自界湖方向插向垛庄，是合围能否闭口的关键一手。' },
      { title: '孟良崮地形', text: '孟良崮是鲁中山区的一处石崮，山顶平坦、四周陡峭，山上无水，岩石坚硬、工事难挖。重火器与车辆上不去，守方也难构筑纵深；双方都只能逐点争夺。' },
      { title: '阻援', text: '外围援军自临沂、天马山两个方向压来，最近的只有一两天路程。野战军以一部兵力分守界湖、坦埠一线迟滞援军，主力集中解决山上，两地相距不过数十里，谁的援军先到，谁就占上风。' },
      { title: '兵力与数字', text: '野战军投入约五个纵队加特纵、地方部队，合计二十余万人；国民党军在鲁中方向可用于解围的约八个整编师（军）、二十万人。各方统计口径不同，本作按分档处理。' },
      { title: '时间与战果', text: '战役自 5 月 13 日夜间发起，至 5 月 16 日结束，前后约四天。整编第 74 师及加强部队被围歼，师长以下多人被俘；野战军亦有相当伤亡。数字各说不一。' },
      { title: '史料分歧', text: '发起时间有 12 日、13 日两说；74 师是主动上崮还是被压上崮、援军推进到何处为止，各材料说法不一；双方伤亡与俘获数字差异较大。游戏内只取时间窗与地理关系，不采用单一统计。' },
    ],
    disclaimer: '本作以公开党史军史资料为背景进行写意改编：地图、兵力、时间线均经游戏化处理；指挥机构与部队以番号、职务代称，不出现具体人物；数字存在统计口径差异，不代表严格战史。',
  },
  playerFaction: 'pla',
  enemyFactions: ['kmt'],
  factions: {
    pla: { name: '华东野战军', color: '#8a3b3b', short: '华野' },
    kmt: { name: '国民党军', color: '#3b5a7a', short: '国' },
  },
  mapWidth: 800,
  mapHeight: 640,
  terrain: [
    { kind: 'ridge', name: '孟良崮山群', points: [[400, 300], [470, 320], [545, 300], [600, 330]], weight: 2 },
    { kind: 'ridge', name: '蛤蟆崮—天马山', points: [[420, 400], [460, 390], [510, 370], [545, 300]], weight: 2 },
    { kind: 'ridge', name: '沂蒙山北麓', points: [[430, 200], [520, 140], [560, 90]], weight: 1 },
    { kind: 'river', name: '沂河', points: [[600, 180], [560, 220], [580, 300], [620, 400], [600, 450]], weight: 2 },
    { kind: 'river', name: '汶河', points: [[380, 190], [430, 230], [400, 300], [380, 360]], weight: 1 },
    { kind: 'pass', name: '垛庄道', points: [[520, 360], [560, 400]], weight: 1 },
  ],
  cities,
  roads,
  armies,
  decisions,
  difficulty,
  balance: {
    battleIntensity: 0.8,
    ambushMultiplier: 1.4,
    routTroopRatio: 0.55,
    routMorale: 25,
    supplyFactor: 1,
    maxFoodDays: 24,
    resupplyDays: 3,
    siegeGarrisonLoss: 0.032,
    siegeGrainLoss: 1,
    desertionPerDay: 0.0015,
    attackerLossCap: 0.02,
    defenderLossCap: 0.045,
  },
  weather: [
    { id: 'clear', label: '晴' },
    { id: 'rain', label: '雨' },
    { id: 'fog', label: '雾' },
  ],
  rulesId: 'menglianggu-1947',
}
