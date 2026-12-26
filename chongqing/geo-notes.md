# 重庆三人行地图资料

地图收录 170 条地点记录，共用 117 个参照点。p1–p38 按攻略机位排序，f1–f75 为餐饮，s1–s57 为景点与交通节点。餐饮和机位的店名、导航词源于同版指南。

## 来源和许可

- 位置数据 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，按 [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供。可以从与本说明同目录的 [geo.js](geo.js) 取得机器可读的衍生数据库。每条记录的 src 直达用作参照的 OSM 要素，anchor 是该地标在 OSM 的原名。
- 通过 [VK Maps 公开 Overpass 服务](https://maps.vk.com/osm/tools/overpass/api/interpreter) 提取。地点快照采用 2026-12-26 05:15–05:16 UTC 的 OSM 基础数据。节点直接采用 lat 与 lon，线和面使用 Overpass 返回的包围盒中心。长江、嘉陵江以 [33684033](https://www.openstreetmap.org/way/33684033)、[33684035](https://www.openstreetmap.org/way/33684035)、[42503494](https://www.openstreetmap.org/way/42503494) 的部分中心线作示意，线宽不代表河宽。
- [Leaflet 1.9.4](https://www.npmjs.com/package/leaflet/v/1.9.4) 来自官方 npm 发布包 leaflet@1.9.4 的 dist/leaflet.js、dist/leaflet.css，去除行尾空白与开发用 sourcemap 引用。保留 [BSD 2-Clause 许可](leaflet-license.txt)。用自制 HTML 标记，不依赖默认 PNG 图标。可选[在线瓦片使用规则](https://operations.osmfoundation.org/policies/tiles/)。

## 精度与用法

- lat、lng 以 WGS84 十进制度表示，供 GPS 和 Leaflet 构图。90 条“地标参考”使用景点、场所或其观景点的地图参照；80 条“片区估算”使用邻街、社区、商场、车站等。多数餐饮共享一个片区位置。相同位置不人为挪动。
- radius 以米计，是按街区、场所尺度预留的人工提示值，不能当作实测误差。地图及附近列表按参照点直线距离筛选，无法判断跨江、上下层、入口与山路。GPS 也受设备与浏览器的定位源影响。
- 高德链接只传城市和检索词，不直接套用 WGS84 作为高德坐标。出发前请在导航中核对门牌、地铁出口和分店。T3 航站楼的中心不能替代集合点。歌乐山、武隆、大足等景区请按当日现场指引入园。
- 默认采用本地河道与地点示意，适用于无网或外网连接不稳的情况。GPS 需点击后授权。若选择在线街道图，浏览器会向 OpenStreetMap 请求可见区域的普通瓦片，服务方因此可能获知大致浏览区域。地图自身不把位置上传至同行同步服务。
