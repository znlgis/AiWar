// @aiwar/content 的对外出口。
//
// 这里只导出 packs（十役的 campaign + rules + narrative 装配结果）。历史上还导出一份
// 单战役的 narrator / corpus / campaigns / defaultCampaign（围魏救赵专用），是旧引擎时代的
// 遗留面：十战统一之后站点只经 PACKS / getPack 取内容，测试也是直接从 ./ops/... 取，
// 那组导出一个消费者都没有。留着它只会让后来者以为「还有第二条内容入口」。
export * from './packs.js'
