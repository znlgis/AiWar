import type { OpsIntelText } from '@aiwar/sim'

/** 十役专属的待核情报句式：每个情报面各备属实/不实两条，按年代与战场措辞。 */
export const INTEL_TEXT: Record<string, OpsIntelText> = {
  'guiling-353bc': {
    logistics: { confirmed: '邯郸粮道告急：{army}转输不继，军中已有饥色。', false: '邯郸粮道尚通：{army}随军之粮可支旬日，暂无需外援。' },
    reinforce: { confirmed: '边亭报：{place}魏军增垒，车骑频有出入。', false: '边亭报：{place}魏营虚张旗鼓，守军似已抽调一空。' },
    weather: { confirmed: '濮水舟人言：{place}一带风雨将至，泥道难行。', false: '濮水舟人言：{place}天时晴明，河水浅缓，可速渡。' },
    morale: { confirmed: '军前传语：{army}久役思归，士气渐有懈意，宜犒赏。', false: '军前传语：{army}气盛可用，正宜乘锐急进。' },
    intent: { confirmed: '斥候传报：{place}魏军已备行装，似将拔营，去向未明。', false: '斥候传报：{place}魏军按兵休整，数日之内不复移动。' },
  },
  'changping-260bc': {
    logistics: { confirmed: '军吏报：{army}军中粟将尽，转输不继。', false: '军吏报：{army}粮秣足支旬日，运道通畅。' },
    reinforce: { confirmed: '斥候报：{place}秦军增垒添灶，似有后军开到。', false: '斥候报：{place}秦军营灶渐稀，守备单弱，可乘隙。' },
    weather: { confirmed: '丹水渡口报：{place}秋雨将至，山道泥泞难行。', false: '丹水渡口报：{place}连日晴燥，丹水可涉，行军无阻。' },
    morale: { confirmed: '军前传语：{army}士卒久困，士气渐疲，宜休整。', false: '军前传语：{army}士气尚盛，可用一战。' },
    intent: { confirmed: '斥候报：{place}秦军有拔营之迹，似将分兵。', false: '斥候报：{place}秦军坚守不出，短期不至他调。' },
  },
  'chibi-208': {
    logistics: { confirmed: '转运吏报：{army}粮草将尽，转运不继。', false: '转运吏报：{army}粮草尚足旬日，江运无阻。' },
    reinforce: { confirmed: '沿江斥候报：{place}曹军舟师增集，似有后队开来。', false: '沿江斥候报：{place}曹军船只稀疏，营中守备空虚。' },
    weather: { confirmed: '江上舟人言：{place}近日风色有变，早晚或起大雾。', false: '江上舟人言：{place}北风正紧，旬日内不见东南风信。' },
    morale: { confirmed: '军中传言：{army}士卒久屯江上，思归渐切。', false: '军中传言：{army}士气正盛，可用一战。' },
    intent: { confirmed: '斥候报：{place}曹军战船渐次移动，似将顺流而下。', false: '斥候报：{place}曹军主力仍泊营中，未见动兵之象。' },
  },
  'feishui-383': {
    logistics: { confirmed: '转运报：{army}粮秣将尽，沿途转运不继。', false: '转运报：{army}粮秣充足，寿阳一线运道无碍。' },
    reinforce: { confirmed: '北来细作报：{place}秦军后队渐至，旌旗相望。', false: '北来细作报：{place}秦军营垒虽众，实已空营。' },
    weather: { confirmed: '淝水渔户言：{place}寒风将至，水面或起大雾。', false: '淝水渔户言：{place}晴日可望，水面平缓，宜速涉。' },
    morale: { confirmed: '军中传言：{army}士卒思归，士气不安。', false: '军中传言：{army}军心尚振，可用决战。' },
    intent: { confirmed: '斥候报：{place}秦军营中车马频动，似将后撤。', false: '斥候报：{place}秦军列阵如故，短期不至退军。' },
  },
  'suiyang-757': {
    logistics: { confirmed: '守城报：{army}粮草将尽，将士已有饥色。', false: '守城报：{army}城储尚可支十日，无须外求。' },
    reinforce: { confirmed: '城外细作报：{place}燕军添营增栅，似有后军开到。', false: '城外细作报：{place}燕军营垒空疏，守备不振。' },
    weather: { confirmed: '城头观天者言：{place}阴云渐合，恐有霜雨。', false: '城头观天者言：{place}天时暂晴，数日之内无雨。' },
    morale: { confirmed: '城头传言：{army}久困思疲，士气渐懈。', false: '城头传言：{army}斗志尚坚，可继续坚守。' },
    intent: { confirmed: '城头望楼报：{place}燕军车马频趋城北，似将移营。', false: '城头望楼报：{place}燕军营寨不动，短期不至移兵。' },
  },
  'ningyuan-1626': {
    logistics: { confirmed: '粮台报：{army}随军粮秣将尽，转运不继。', false: '粮台报：{army}粮草尚足旬日，辽西运道通畅。' },
    reinforce: { confirmed: '塘报：{place}后金军增设营垒，似有新军开到。', false: '塘报：{place}后金营中烟火渐稀，守备空虚。' },
    weather: { confirmed: '海边渔民言：{place}北风渐紧，恐有霜雪。', false: '海边渔民言：{place}天晴风缓，数日内海面不冻。' },
    morale: { confirmed: '城头传语：{army}守御既久，士卒已有疲态。', false: '城头传语：{army}士气尚壮，可当一战。' },
    intent: { confirmed: '哨探报：{place}后金军有拆营之迹，似将移师。', false: '哨探报：{place}后金军仍掘壕坚守，短期不至他调。' },
  },
  'siduchishui-1935': {
    logistics: { confirmed: '供给站报：{army}随军口粮将尽，运输线不继。', false: '供给站报：{army}粮食可支数日，沿线补给仍通。' },
    reinforce: { confirmed: '前哨报：{place}敌军增筑工事，后续番号不明的队伍开到。', false: '前哨报：{place}敌军防务松懈，主力似已他调。' },
    weather: { confirmed: '渡口报：{place}上游云重，近日山雨将至、河水将涨。', false: '渡口报：{place}天气晴稳，数日内水势平缓，宜速渡。' },
    morale: { confirmed: '连队传语：{army}连日奔走，干部战士疲惫，需整补。', false: '连队传语：{army}士气饱满，能继续行军作战。' },
    intent: { confirmed: '侦察队报：{place}敌军已有开拔迹象，去向未明。', false: '侦察队报：{place}敌军仍在原地构筑，短期不会移动。' },
  },
  'menglianggu-1947': {
    logistics: { confirmed: '后勤报：{army}随军粮弹将尽，运输队未及时跟进。', false: '后勤报：{army}粮弹尚足，补给线通畅。' },
    reinforce: { confirmed: '前哨报：{place}敌军调动频繁，似有增援开到。', false: '前哨报：{place}敌军兵力薄弱，主力已撤走。' },
    weather: { confirmed: '观察哨报：{place}山头云雾将合，能见度转差。', false: '观察哨报：{place}天晴云薄，数日内无大雾干扰。' },
    morale: { confirmed: '连队汇报：{army}连日苦战，疲劳较重，需要休整。', false: '连队汇报：{army}斗志旺盛，可继续投入战斗。' },
    intent: { confirmed: '侦察分队报：{place}敌军已有转移迹象，队形向山外展开。', false: '侦察分队报：{place}敌军仍在固守，短期不至突围。' },
  },
  'tashan-1948': {
    logistics: { confirmed: '后勤报：{army}粮弹告急，运输线受炮火威胁。', false: '后勤报：{army}粮弹尚足，后方输送线正常。' },
    reinforce: { confirmed: '前沿观察所报：{place}敌军侧后尘土大起，似有后续部队赶到。', false: '前沿观察所报：{place}敌军阵线稀疏，主力已被抽走。' },
    weather: { confirmed: '气象站报：{place}云低风紧，可能影响海面火力与观测。', false: '气象站报：{place}能见度好，数日内天气无大变化。' },
    morale: { confirmed: '连队汇报：{army}伤亡较重，战士疲劳，需整补。', false: '连队汇报：{army}士气高昂，阵地稳固。' },
    intent: { confirmed: '前沿观察所报：{place}敌军开始转移集结，似将再攻。', false: '前沿观察所报：{place}敌军按兵不动，短期无攻势。' },
  },
  'huaihai-1948': {
    logistics: { confirmed: '支前站报：{army}粮弹将尽，运输队伍未能及时赶到。', false: '支前站报：{army}粮弹充足，后方运输线畅通。' },
    reinforce: { confirmed: '侦察报：{place}敌军调动频繁，后续部队正在集结。', false: '侦察报：{place}敌军兵力空虚，主力似已收缩。' },
    weather: { confirmed: '气象报：{place}连日阴雨，道路泥泞将影响车队行动。', false: '气象报：{place}天晴路干，数日内不会降雨。' },
    morale: { confirmed: '政工汇报：{army}连续作战，战士疲劳较重，宜整补。', false: '政工汇报：{army}士气正旺，求战心切。' },
    intent: { confirmed: '侦察报：{place}敌军车马已动，似将向西南方向撤退。', false: '侦察报：{place}敌军仍在原阵地固守，短期不至转移。' },
  },
}
