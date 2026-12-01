import type {
  OpsCampaign, OpsCityDef, OpsRoadDef, OpsArmyDef, DecisionNodeDef, Difficulty, DifficultyId,
} from '@aiwar/sim'

// 塔山阻击战（1948 年 10 月）：辽西走廊最窄处的 14 个点。
// 坐标以简报给定的 14 城表为底：只把高桥、铁路桥两处各挪了十余像素，因为原值
// 与锦西、塔山堡的间距不足 55（UI 标签会叠字），其余坐标不动。
// 走廊顺序：锦州—义县—大虎山是我方后方，锦西—葫芦岛—兴城—绥中—山海关是敌方纵深，
// 塔山堡、白台山、铁路桥三点卡在锦西通往锦州的必经窄口上。
const cities: OpsCityDef[] = [
  { id: 'jinzhou', name: '锦州', x: 620, y: 170, owner: 'kmt', kind: 'capital', terrain: 'plain', garrison: 30000, wall: 2.6, grain: 80 },
  { id: 'yixian', name: '义县', x: 500, y: 160, owner: 'pla', kind: 'city', terrain: 'plain', garrison: 6000, wall: 1.8, grain: 30 },
  { id: 'dahushan', name: '大虎山', x: 380, y: 120, owner: 'pla', kind: 'city', terrain: 'plain', garrison: 4000, wall: 1.6, grain: 20 },
  { id: 'hongluoxian', name: '虹螺岘', x: 520, y: 250, owner: 'kmt', kind: 'city', terrain: 'mountain', garrison: 5000, wall: 1.7, grain: 22 },
  { id: 'gaoqiao', name: '高桥', x: 596, y: 286, owner: 'kmt', kind: 'city', terrain: 'plain', garrison: 4000, wall: 1.6, grain: 16 },
  { id: 'tashan', name: '塔山堡', x: 560, y: 360, owner: 'pla', kind: 'fort', terrain: 'plain', garrison: 12000, wall: 2.2, grain: 40 },
  { id: 'baitaishan', name: '白台山', x: 500, y: 330, owner: 'pla', kind: 'fort', terrain: 'mountain', garrison: 9000, wall: 2.0, grain: 30 },
  { id: 'tieluqiao', name: '铁路桥', x: 598, y: 420, owner: 'pla', kind: 'fort', terrain: 'plain', garrison: 6000, wall: 2.2, grain: 25 },
  { id: 'jinxi', name: '锦西', x: 640, y: 330, owner: 'kmt', kind: 'capital', terrain: 'plain', garrison: 22000, wall: 2.4, grain: 60 },
  { id: 'huludao', name: '葫芦岛', x: 720, y: 380, owner: 'kmt', kind: 'port', terrain: 'water', garrison: 15000, wall: 2.2, grain: 70 },
  { id: 'xingcheng', name: '兴城', x: 730, y: 300, owner: 'kmt', kind: 'city', terrain: 'plain', garrison: 6000, wall: 1.7, grain: 22 },
  { id: 'suizhong', name: '绥中', x: 760, y: 240, owner: 'kmt', kind: 'city', terrain: 'plain', garrison: 5000, wall: 1.6, grain: 18 },
  { id: 'shanhaiguan', name: '山海关', x: 700, y: 180, owner: 'kmt', kind: 'fort', terrain: 'mountain', garrison: 12000, wall: 2.4, grain: 40 },
  { id: 'jiulongshan', name: '九龙山', x: 470, y: 410, owner: 'pla', kind: 'fort', terrain: 'mountain', garrison: 3000, wall: 1.7, grain: 12 },
]

// 26 条道路。锦西—塔山堡 1 天是东进兵团的主攻走廊，塔山堡—铁路桥 1 天、
// 白台山—塔山堡 1 天是防线内部的三点互援；锦西—高桥—塔山堡与锦西—铁路桥是两条
// 可以绕过正面窄口的迂回道，走它们要多花 1—2 天，而且照样得经过我军的阵地。
const roads: OpsRoadDef[] = [
  { id: 't1', from: 'jinxi', to: 'tashan', days: 1, kind: 'rail', name: '铁路走廊' },
  { id: 't2', from: 'huludao', to: 'jinxi', days: 1, kind: 'road', name: '锦葫公路' },
  { id: 't3', from: 'jinxi', to: 'gaoqiao', days: 2, kind: 'road' },
  { id: 't4', from: 'gaoqiao', to: 'jinzhou', days: 2, kind: 'road' },
  { id: 't5', from: 'tashan', to: 'jinzhou', days: 2, kind: 'road', name: '锦塔公路' },
  { id: 't6', from: 'tashan', to: 'tieluqiao', days: 1, kind: 'road', name: '前沿联络路' },
  { id: 't7', from: 'baitaishan', to: 'tashan', days: 1, kind: 'road' },
  { id: 't8', from: 'baitaishan', to: 'jiulongshan', days: 2, kind: 'road' },
  { id: 't9', from: 'tieluqiao', to: 'jiulongshan', days: 2, kind: 'road' },
  { id: 't10', from: 'jinzhou', to: 'yixian', days: 2, kind: 'rail', name: '北宁线' },
  { id: 't11', from: 'huludao', to: 'xingcheng', days: 1, kind: 'road' },
  { id: 't12', from: 'xingcheng', to: 'suizhong', days: 2, kind: 'road' },
  { id: 't13', from: 'suizhong', to: 'shanhaiguan', days: 2, kind: 'road' },
  { id: 't14', from: 'tashan', to: 'gaoqiao', days: 1, kind: 'road' },
  { id: 't15', from: 'jinxi', to: 'xingcheng', days: 2, kind: 'road' },
  { id: 't16', from: 'jinzhou', to: 'hongluoxian', days: 2, kind: 'road' },
  { id: 't17', from: 'hongluoxian', to: 'gaoqiao', days: 2, kind: 'road' },
  { id: 't18', from: 'yixian', to: 'dahushan', days: 3, kind: 'road' },
  { id: 't19', from: 'huludao', to: 'shanhaiguan', days: 3, kind: 'road' },
  { id: 't20', from: 'baitaishan', to: 'jinzhou', days: 2, kind: 'road' },
  { id: 't21', from: 'jiulongshan', to: 'jinzhou', days: 3, kind: 'road' },
  { id: 't22', from: 'yixian', to: 'tashan', days: 3, kind: 'road' },
  { id: 't23', from: 'hongluoxian', to: 'jiulongshan', days: 2, kind: 'road' },
  { id: 't24', from: 'huludao', to: 'suizhong', days: 3, kind: 'road' },
  { id: 't25', from: 'tieluqiao', to: 'jinxi', days: 2, kind: 'road' },
  { id: 't26', from: 'gaoqiao', to: 'baitaishan', days: 2, kind: 'road' },
]

// 部队：我方 5 支约 6.8 万（简报写「约 6.1 万」，按分项 3 万 + 2.2 万 + 0.8 万 + 0.5 万 + 0.3 万之和为 6.8 万，
// 取分项实数）；敌方 7 支约 11.8 万（分项相加 3 + 2.5 + 2 + 1.8 + 1 + 0.5 + 3 = 13.8 万，其中锦州守军 3 万
// 是攻锦目标、不参加阻援，东进兵团实为 10.8 万）。双方野战兵力比约 0.63，靠工事与时限制胜。
const armies: OpsArmyDef[] = [
  { id: 'pla-4col', name: '第四纵队', faction: 'pla', commander: '纵队部', troops: 32000, type: 'infantry', morale: 84, fatigue: 10, training: 1.12, foodDays: 24, city: 'tashan', stealth: 0.25 },
  { id: 'pla-11col', name: '第十一纵队', faction: 'pla', commander: '纵队部', troops: 22000, type: 'infantry', morale: 82, fatigue: 10, training: 1.08, foodDays: 22, city: 'baitaishan', stealth: 0.25 },
  { id: 'pla-indep', name: '独立第四师', faction: 'pla', commander: '师部', troops: 8000, type: 'infantry', morale: 80, fatigue: 12, training: 1.02, foodDays: 20, city: 'tieluqiao', stealth: 0.3 },
  { id: 'pla-indep6', name: '独立第六师', faction: 'pla', commander: '师部', troops: 5000, type: 'infantry', morale: 78, fatigue: 12, training: 1.0, foodDays: 18, city: 'jiulongshan', stealth: 0.3 },
  { id: 'pla-artillery', name: '炮兵群', faction: 'pla', commander: '炮兵团部', troops: 3000, type: 'mixed', morale: 82, fatigue: 8, training: 1.15, foodDays: 20, city: 'tashan', stealth: 0.2 },
  { id: 'kmt-54', name: '第 54 军', faction: 'kmt', commander: '军部', troops: 30000, type: 'mixed', morale: 66, fatigue: 8, training: 1.0, foodDays: 18, city: 'jinxi' },
  { id: 'kmt-62', name: '第 62 军', faction: 'kmt', commander: '军部', troops: 25000, type: 'infantry', morale: 62, fatigue: 8, training: 0.95, foodDays: 18, city: 'jinxi' },
  { id: 'kmt-95', name: '整编第 95 师', faction: 'kmt', commander: '师部', troops: 20000, type: 'mixed', morale: 64, fatigue: 10, training: 1.0, foodDays: 16, city: 'huludao' },
  { id: 'kmt-39', name: '第 39 军', faction: 'kmt', commander: '军部', troops: 18000, type: 'infantry', morale: 60, fatigue: 10, training: 0.95, foodDays: 16, city: 'huludao' },
  { id: 'kmt-temp', name: '暂编第 62 师', faction: 'kmt', commander: '师部', troops: 10000, type: 'infantry', morale: 58, fatigue: 14, training: 0.9, foodDays: 14, city: 'gaoqiao' },
  { id: 'kmt-navy', name: '海军舰炮队', faction: 'kmt', commander: '舰队指挥', troops: 5000, type: 'fleet', morale: 70, fatigue: 6, training: 1.1, foodDays: 24, city: 'huludao', naval: true },
  { id: 'kmt-jinzhou', name: '锦州守军', faction: 'kmt', commander: '守备部', troops: 30000, type: 'mixed', morale: 60, fatigue: 10, training: 0.95, foodDays: 20, city: 'jinzhou' },
]

// 决策 d1—d7：史实项一律 recommended（opt1）。每个选项都改盘面（旗标之外还动部队、
// 城邑或对方兵力），保证「选了等于没选」的空选项不会出现。
const decisions: DecisionNodeDef[] = [
  {
    id: 'd1', title: '防线怎么摆', prompt: '前指到塔山看地形：正面不到二十里，铁路桥、塔山堡、白台山三点最要紧。防线怎么配？',
    options: [
      { id: 'opt1', label: '重点守铁路桥与白台山，纵深配置', desc: '三点为支撑，前沿少摆人，主力留纵深。', hint: '历史选择：以村落为支撑、纵深梯次配置。', recommended: true },
      { id: 'opt2', label: '宽正面一线摆开', desc: '处处设防，处处不厚。', hint: '正面宽、纵深浅，容易被炮火压垮。' },
      { id: 'opt3', label: '前出到高桥迎击', desc: '把阵地推到敌援兵出口。', hint: '离开工事，风险极大。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd2', title: '留不留预备队', prompt: '纵队手里还捏着一点机动兵力。是压上一线，还是留作预备队？',
    options: [
      { id: 'opt1', label: '留一个师作预备队', desc: '前沿吃紧时可随时补入。', hint: '历史选择：保持纵深反击力量。', recommended: true },
      { id: 'opt2', label: '全部上一线', desc: '第一线火力最厚，但经不起消耗。', hint: '一锤子买卖。' },
      { id: 'opt3', label: '只留两个团', desc: '折中，前沿略厚、纵深略薄。', hint: '两头都不够。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd3', title: '敌军首日猛攻', prompt: '东进兵团首轮攻击以炮火开路，两个军沿铁路两侧压上来。前沿怎么应对？',
    options: [
      { id: 'opt1', label: '按计划反冲击，把突入之敌打回去', desc: '前沿支撑点丢一个就夺一个。', hint: '历史选择：白天失、夜间夺。', recommended: true },
      { id: 'opt2', label: '死守不退，逐屋争夺', desc: '寸土不让，消耗极大。', hint: '阵地守住了，人也打光了。' },
      { id: 'opt3', label: '让出前沿，退守二线', desc: '保存兵力，但阵地收缩。', hint: '一线就此松动。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd4', title: '伤亡过大怎么办', prompt: '连日接战，前沿营连减员很快，部队疲劳。是补人、要援，还是后撤？',
    options: [
      { id: 'opt1', label: '补预备队，前沿部队轮换', desc: '用纵深换前沿喘息，阵脚不乱。', hint: '历史选择：轮番上阵、边打边整。', recommended: true },
      { id: 'opt2', label: '请求后方增援', desc: '等援兵到，前沿继续硬顶。', hint: '援兵远，未必赶得上。' },
      { id: 'opt3', label: '后撤收紧阵地', desc: '拉直防线，缩短正面。', hint: '主动放弃一部分阵地。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd5', title: '锦州总攻日', prompt: '攻锦部队定于本日发起总攻。东进兵团也知道，拼命往塔山压。这一日怎么打？',
    options: [
      { id: 'opt1', label: '继续死守，把援兵钉在塔山', desc: '前沿不退，哪怕建制打散。', hint: '历史选择：总攻当日塔山岿然不动。', recommended: true },
      { id: 'opt2', label: '提前反攻，打乱其攻击准备', desc: '以攻代守，成败难料。', hint: '离开工事，容易吃亏。' },
      { id: 'opt3', label: '固守待变，只补缺口', desc: '不主动出击，收缩防守。', hint: '稳，但前沿压力全吃下。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd6', title: '海上舰炮', prompt: '海面舰炮开始向方阵地压制，落点集中，工事损毁严重。如何处置？',
    options: [
      { id: 'opt1', label: '分散配置，抢修加固工事', desc: '小阵地、多掩体，白天散了晚上修。', hint: '历史选择：靠工事和分散扛炮火。', recommended: true },
      { id: 'opt2', label: '后撤到炮火够不到的地方', desc: '避炮，但把前沿让出去。', hint: '阵地一让，就难收回。' },
      { id: 'opt3', label: '请求炮兵反击', desc: '以炮制炮，弹药消耗很大。', hint: '代价是后续火力不足。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd7', title: '锦州既下', prompt: '锦州攻克，援兵攻势顿挫。前沿报告敌军有后撤迹象。下一步？',
    options: [
      { id: 'opt1', label: '转守为攻，跟踪追击', desc: '趁其脱离阵地，抓一把俘虏与装备。', hint: '历史选择：锦州一克，阻击任务即告完成并转入追击。', recommended: true },
      { id: 'opt2', label: '固守待命，清点伤亡', desc: '稳住阵地，转入整理。', hint: '稳，但战果有限。' },
      { id: 'opt3', label: '撤出阵地休整', desc: '把部队换下来，交防给后续部队。', hint: '保存建制，放弃追击。' },
    ],
    defaultOption: 'opt1',
  },
]

// 难度：只改情报、补给与决策时限，scoreFactor 一律 1.0（见 docs/09 §2.7）。
const difficulty: Record<DifficultyId, Difficulty> = {
  hist: { id: 'hist', name: '史实', scoreFactor: 1, label: '情报及时，敌军按原计划逐次投入', intelDelay: 1, strengthError: 0.15, falseReportPerTenDays: 0.15, scoutEfficiency: 1.2, enemyIntelQuality: 0.8, feintBreakChance: 0.15, decisionSeconds: 120, supplyFactor: 0.9, defaultQuality: 0.9 },
  normal: { id: 'normal', name: '常规', scoreFactor: 1, label: '情报略有延迟，敌军会调整主攻方向', intelDelay: 2, strengthError: 0.26, falseReportPerTenDays: 0.4, scoutEfficiency: 1, enemyIntelQuality: 1, feintBreakChance: 0.25, decisionSeconds: 100, supplyFactor: 1, defaultQuality: 0.7 },
  hard: { id: 'hard', name: '困难', scoreFactor: 1, label: '假报增多，敌军援兵到得更快', intelDelay: 3, strengthError: 0.4, falseReportPerTenDays: 1, scoutEfficiency: 0.85, enemyIntelQuality: 1.2, feintBreakChance: 0.4, decisionSeconds: 80, supplyFactor: 1.1, defaultQuality: 0.4 },
  hell: { id: 'hell', name: '地狱', scoreFactor: 1, label: '情报含混，敌军不惜代价连续猛攻', intelDelay: 4, strengthError: 0.55, falseReportPerTenDays: 1.8, scoutEfficiency: 0.7, enemyIntelQuality: 1.4, feintBreakChance: 0.55, decisionSeconds: 60, supplyFactor: 1.2, defaultQuality: 0.15 },
}

export const tashanCampaign: OpsCampaign = {
  meta: {
    id: 'tashan-1948',
    title: '塔山阻击战',
    subtitle: '锦州战役 · 1948 年 10 月',
    era: '解放战争',
    premise: '攻锦部队把阻援线摆在塔山堡—白台山一线，宽不到二十里，无险可守；锦西、葫芦岛的东进兵团昼夜来攻。',
    dateLabel: '1948 年 10 月 · 锦州外围',
    startLabel: '第一日',
    playerRole: '塔山阻援部队指挥员（纵队视角，不具名）',
    background:
      '1948 年秋，东北野战军主力南下北宁线，切断锦州与关内的联系，锦州被围。为解锦州之围，锦西、葫芦岛的部队编成东进兵团，沿辽西走廊向锦州增援。塔山堡至白台山一线是走廊最窄处，宽不到二十里，既无山险也无坚城，却是援兵必经的咽喉。阻援部队以村落、铁路路基和圩墙为依托抢修工事，在正面狭窄、纵深有限的阵地上，与兵力、火力都占优势的东进兵团连续接战，一直顶到锦州总攻发起、锦州被攻克。',
    objective: '守住塔山防线至锦州总攻发起（第 12 日），不让东进兵团越过铁路桥—白台山一线。',
    infoTip: '敌军炮火与海上舰炮会集中压制前沿；部队减员到一定程度会动摇阵地。守住阵地的关键不是硬拼，是纵深、轮换和工事。',
    dossier: [
      { title: '战略背景', text: '1948 年秋，东北野战军主力南下北宁线，先取义县、切断锦州与关内的联系，锦州成为孤城。为解锦州之围，锦西、葫芦岛的部队编成东进兵团，沿辽西走廊东援。阻援与攻城是同一盘棋：塔山守不住，攻锦部队就要腹背受敌。' },
      { title: '战场地形', text: '辽西走廊在塔山堡一带最窄，正面不到二十里。地形以低缓丘陵、村落和铁路路基为主，无险可守。铁路桥、塔山堡、白台山三点是防线支撑，谁卡住这三点，谁就卡住了锦西通往锦州的路。' },
      { title: '双方兵力', text: '阻援方向约 6.8 万人，编成两个纵队另两个独立师和炮兵群；东进兵团约 10.8 万人，编成第 54 军、第 62 军、整编第 95 师、第 39 军和暂编第 62 师，另有海上舰炮支援。兵力上对方占优，地形上对方展不开。' },
      { title: '工事与打法', text: '部队进至塔山后连夜抢修工事，以村落为支撑点，依托铁路路基、圩墙和沟渠构筑多道阵地，前沿少摆人、主力留纵深，白天丢掉的支撑点当夜组织反冲击夺回。炮火与步兵协同，是守住窄正面的关键。' },
      { title: '第 12 日总攻', text: '攻锦部队定于第 12 日发起总攻。总攻当日，东进兵团以最密集的炮火和兵力向塔山压来，仍未越过防线；锦州攻克后，东进兵团攻势顿挫，向锦西、葫芦岛方向后撤，阻击任务完成。' },
      { title: '数字与评价', text: '双方投入兵力和减员数字，公开资料口径不一，本作只按分档处理：守住即达成战役目的，减员多少决定是「惨胜」还是「完胜」。具体数字不作为胜负判定依据。' },
      { title: '时间线', text: '第 1—2 日 部队进入阵地、抢修工事；第 3 日 援兵前出接战；第 4—11 日 连续猛攻与轮换；第 12 日 锦州总攻；第 13 日起 敌攻势衰减、转为后撤。' },
    ],
    disclaimer: '本作以公开党史军史资料为背景进行写意改编：地图、兵力、时间线均经游戏化处理；指挥机构以职务代称，不出现具体人物；番号采用中性写法，数字存在统计口径差异，不代表严格战史。',
  },
  playerFaction: 'pla',
  enemyFactions: ['kmt'],
  factions: {
    pla: { name: '解放军', color: '#8a3b3b', short: '解' },
    kmt: { name: '国民党军', color: '#3b5a7a', short: '国' },
  },
  mapWidth: 820,
  mapHeight: 620,
  cities,
  roads,
  armies,
  decisions,
  difficulty,
  balance: {
    battleIntensity: 0.72,
    ambushMultiplier: 1.4,
    routTroopRatio: 0.5,
    routMorale: 22,
    supplyFactor: 1,
    maxFoodDays: 24,
    resupplyDays: 3,
    siegeGarrisonLoss: 0.018,
    siegeGrainLoss: 1,
    desertionPerDay: 0.0015,
    attackerLossCap: 0.016,
    defenderLossCap: 0.034,
  },
  weather: [
    { id: 'clear', label: '晴' },
    { id: 'rain', label: '雨' },
    { id: 'fog', label: '雾' },
  ],
  rulesId: 'tashan-1948',
}
