// 战役配图索引。key 必须与 packs.ts 里 pack.id 一致（即各 campaign meta.id）。
//
// 这些图是「写意古地图」风格的 AI 底图，只承担气氛，不承担信息：
// 地图上真正的城邑、道路、势力范围仍由 MapStage.vue 的 SVG 实时绘制。
// 拿不到图（改了 id、漏打包）时返回 undefined，调用方按无图降级，不报错。
//
// 重新生成：python scripts/asset-src/_prepare.py && python scripts/build_site_art.py
import guiling from './guiling-353bc.jpg'
import chibi from './chibi-208.jpg'
import feishui from './feishui-383.jpg'
import sidu from './siduchishui-1935.jpg'
import huaihai from './huaihai-1948.jpg'
import changping from './changping-260bc.jpg'
import ningyuan from './ningyuan-1626.jpg'
import tashan from './tashan-1948.jpg'
import menglianggu from './menglianggu-1947.jpg'
import suiyang from './suiyang-757.jpg'

export const CAMPAIGN_ART: Record<string, string> = {
  'guiling-353bc': guiling,
  'chibi-208': chibi,
  'feishui-383': feishui,
  'siduchishui-1935': sidu,
  'huaihai-1948': huaihai,
  'changping-260bc': changping,
  'ningyuan-1626': ningyuan,
  'tashan-1948': tashan,
  'menglianggu-1947': menglianggu,
  'suiyang-757': suiyang,
}

export function campaignArt(packId: string): string | undefined {
  return CAMPAIGN_ART[packId]
}
