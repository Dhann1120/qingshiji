// 常见食物营养数据（每 100g 可食部分，数值为估算值，参考中国食物成分表及常见营养标签）
// 字段：name 名称, cat 分类, kcal 热量, p 蛋白质(g), c 碳水(g), f 脂肪(g), unit 常用单位, ug 每单位克数
const FOOD_DB = [
  // 主食
  { name: "米饭", cat: "主食", kcal: 116, p: 2.6, c: 25.9, f: 0.3, unit: "碗", ug: 150 },
  { name: "糙米饭", cat: "主食", kcal: 111, p: 2.6, c: 23, f: 0.9, unit: "碗", ug: 150 },
  { name: "白粥", cat: "主食", kcal: 46, p: 1.1, c: 9.9, f: 0.3, unit: "碗", ug: 250 },
  { name: "小米粥", cat: "主食", kcal: 46, p: 1.4, c: 8.4, f: 0.7, unit: "碗", ug: 250 },
  { name: "馒头", cat: "主食", kcal: 223, p: 7, c: 47, f: 1.1, unit: "个", ug: 100 },
  { name: "白吐司", cat: "主食", kcal: 266, p: 8.5, c: 49, f: 3.5, unit: "片", ug: 35 },
  { name: "全麦面包", cat: "主食", kcal: 246, p: 13, c: 41, f: 3.4, unit: "片", ug: 35 },
  { name: "面条（煮熟）", cat: "主食", kcal: 110, p: 3.9, c: 24.3, f: 0.4, unit: "碗", ug: 250 },
  { name: "燕麦片（干）", cat: "主食", kcal: 377, p: 13, c: 66, f: 6.7, unit: "份", ug: 40 },
  { name: "红薯", cat: "主食", kcal: 86, p: 1.6, c: 20, f: 0.1, unit: "个", ug: 200 },
  { name: "玉米", cat: "主食", kcal: 112, p: 4, c: 22.8, f: 1.2, unit: "根", ug: 150 },
  { name: "土豆", cat: "主食", kcal: 77, p: 2, c: 17, f: 0.1, unit: "个", ug: 150 },
  { name: "饺子（猪肉白菜）", cat: "主食", kcal: 220, p: 9, c: 25, f: 9, unit: "个", ug: 20 },
  { name: "肉包子", cat: "主食", kcal: 227, p: 8, c: 33, f: 7, unit: "个", ug: 80 },
  { name: "油条", cat: "主食", kcal: 388, p: 7, c: 51, f: 17.6, unit: "根", ug: 60 },

  // 肉蛋奶豆
  { name: "鸡胸肉（熟）", cat: "蛋白质", kcal: 165, p: 31, c: 0, f: 3.6, unit: "块", ug: 120 },
  { name: "鸡腿肉（去皮熟）", cat: "蛋白质", kcal: 180, p: 26, c: 0, f: 8, unit: "只", ug: 100 },
  { name: "鸡蛋", cat: "蛋白质", kcal: 144, p: 13.3, c: 2.8, f: 8.8, unit: "个", ug: 50 },
  { name: "鸡蛋白", cat: "蛋白质", kcal: 52, p: 11, c: 0.7, f: 0.2, unit: "个", ug: 33 },
  { name: "瘦牛肉（熟）", cat: "蛋白质", kcal: 190, p: 30, c: 0, f: 7, unit: "份", ug: 100 },
  { name: "猪里脊（熟）", cat: "蛋白质", kcal: 155, p: 28, c: 0, f: 5, unit: "份", ug: 100 },
  { name: "红烧肉", cat: "蛋白质", kcal: 450, p: 8, c: 5, f: 45, unit: "块", ug: 30 },
  { name: "三文鱼", cat: "蛋白质", kcal: 208, p: 20, c: 0, f: 13, unit: "份", ug: 100 },
  { name: "虾仁（熟）", cat: "蛋白质", kcal: 99, p: 24, c: 0.2, f: 0.3, unit: "份", ug: 100 },
  { name: "鳕鱼/白肉鱼", cat: "蛋白质", kcal: 82, p: 18, c: 0, f: 0.7, unit: "份", ug: 100 },
  { name: "金枪鱼罐头（水浸）", cat: "蛋白质", kcal: 116, p: 26, c: 0, f: 1, unit: "罐", ug: 100 },
  { name: "豆腐", cat: "蛋白质", kcal: 84, p: 8, c: 3, f: 4.5, unit: "块", ug: 150 },
  { name: "无糖豆浆", cat: "蛋白质", kcal: 31, p: 3, c: 1.5, f: 1.6, unit: "杯", ug: 250 },
  { name: "全脂牛奶", cat: "蛋白质", kcal: 65, p: 3.2, c: 4.8, f: 3.6, unit: "盒", ug: 250 },
  { name: "脱脂牛奶", cat: "蛋白质", kcal: 35, p: 3.4, c: 5, f: 0.1, unit: "盒", ug: 250 },
  { name: "无糖希腊酸奶", cat: "蛋白质", kcal: 73, p: 10, c: 4, f: 2, unit: "杯", ug: 150 },
  { name: "含糖酸奶", cat: "蛋白质", kcal: 86, p: 2.8, c: 12, f: 2.7, unit: "盒", ug: 200 },
  { name: "乳清蛋白粉", cat: "蛋白质", kcal: 380, p: 75, c: 8, f: 5, unit: "勺", ug: 30 },

  // 蔬菜
  { name: "西兰花", cat: "蔬菜", kcal: 34, p: 2.8, c: 7, f: 0.4, unit: "份", ug: 150 },
  { name: "菠菜", cat: "蔬菜", kcal: 23, p: 2.9, c: 3.6, f: 0.4, unit: "份", ug: 150 },
  { name: "生菜", cat: "蔬菜", kcal: 15, p: 1.4, c: 2.9, f: 0.2, unit: "份", ug: 100 },
  { name: "番茄", cat: "蔬菜", kcal: 18, p: 0.9, c: 3.9, f: 0.2, unit: "个", ug: 150 },
  { name: "黄瓜", cat: "蔬菜", kcal: 15, p: 0.7, c: 3.6, f: 0.1, unit: "根", ug: 200 },
  { name: "胡萝卜", cat: "蔬菜", kcal: 41, p: 0.9, c: 9.6, f: 0.2, unit: "根", ug: 100 },
  { name: "清炒时蔬（带油）", cat: "蔬菜", kcal: 75, p: 2, c: 5, f: 5.5, unit: "盘", ug: 200 },

  // 水果
  { name: "苹果", cat: "水果", kcal: 52, p: 0.3, c: 14, f: 0.2, unit: "个", ug: 200 },
  { name: "香蕉", cat: "水果", kcal: 89, p: 1.1, c: 23, f: 0.3, unit: "根", ug: 120 },
  { name: "橙子", cat: "水果", kcal: 47, p: 0.9, c: 12, f: 0.1, unit: "个", ug: 180 },
  { name: "葡萄", cat: "水果", kcal: 69, p: 0.7, c: 18, f: 0.2, unit: "份", ug: 100 },
  { name: "西瓜", cat: "水果", kcal: 30, p: 0.6, c: 7.6, f: 0.2, unit: "块", ug: 300 },
  { name: "蓝莓", cat: "水果", kcal: 57, p: 0.7, c: 14.5, f: 0.3, unit: "盒", ug: 125 },
  { name: "猕猴桃", cat: "水果", kcal: 61, p: 1.1, c: 15, f: 0.5, unit: "个", ug: 80 },

  // 家常菜 / 外卖
  { name: "番茄炒蛋", cat: "菜品", kcal: 95, p: 5, c: 5, f: 6.5, unit: "份", ug: 200 },
  { name: "宫保鸡丁", cat: "菜品", kcal: 190, p: 14, c: 9, f: 11, unit: "份", ug: 250 },
  { name: "鸡胸肉沙拉", cat: "菜品", kcal: 90, p: 9, c: 5, f: 4, unit: "份", ug: 300 },
  { name: "麻辣烫（含汤估算）", cat: "菜品", kcal: 90, p: 5, c: 8, f: 4.5, unit: "碗", ug: 500 },
  { name: "蛋炒饭", cat: "菜品", kcal: 190, p: 5, c: 27, f: 7, unit: "份", ug: 300 },
  { name: "炒面", cat: "菜品", kcal: 180, p: 5, c: 25, f: 7, unit: "份", ug: 300 },
  { name: "牛肉汉堡", cat: "菜品", kcal: 250, p: 13, c: 28, f: 10, unit: "个", ug: 200 },
  { name: "炸鸡", cat: "菜品", kcal: 290, p: 17, c: 10, f: 20, unit: "块", ug: 100 },
  { name: "披萨", cat: "菜品", kcal: 266, p: 11, c: 33, f: 10, unit: "块", ug: 100 },
  { name: "寿司卷", cat: "菜品", kcal: 150, p: 5, c: 28, f: 2, unit: "个", ug: 30 },

  // 零食饮料
  { name: "混合坚果", cat: "零食", kcal: 600, p: 18, c: 20, f: 52, unit: "小把", ug: 25 },
  { name: "花生", cat: "零食", kcal: 567, p: 26, c: 16, f: 49, unit: "小把", ug: 25 },
  { name: "薯片", cat: "零食", kcal: 536, p: 7, c: 53, f: 35, unit: "袋", ug: 70 },
  { name: "牛奶巧克力", cat: "零食", kcal: 535, p: 7.7, c: 59, f: 30, unit: "块", ug: 20 },
  { name: "饼干", cat: "零食", kcal: 433, p: 7, c: 70, f: 14, unit: "片", ug: 10 },
  { name: "奶油蛋糕", cat: "零食", kcal: 350, p: 5, c: 45, f: 17, unit: "块", ug: 100 },
  { name: "冰淇淋", cat: "零食", kcal: 207, p: 3.5, c: 24, f: 11, unit: "支", ug: 80 },
  { name: "可乐", cat: "饮料", kcal: 43, p: 0, c: 10.6, f: 0, unit: "罐", ug: 330 },
  { name: "奶茶（全糖）", cat: "饮料", kcal: 55, p: 0.8, c: 9, f: 1.8, unit: "杯", ug: 500 },
  { name: "拿铁（无糖）", cat: "饮料", kcal: 53, p: 3, c: 4.5, f: 2.6, unit: "杯", ug: 350 },
  { name: "美式咖啡", cat: "饮料", kcal: 2, p: 0.1, c: 0.3, f: 0, unit: "杯", ug: 350 },
  { name: "啤酒", cat: "饮料", kcal: 43, p: 0.5, c: 3.6, f: 0, unit: "罐", ug: 330 },

  // 油脂调料
  { name: "食用油", cat: "油脂", kcal: 899, p: 0, c: 0, f: 99.9, unit: "勺", ug: 10 },
  { name: "蛋黄沙拉酱", cat: "油脂", kcal: 680, p: 1, c: 1.5, f: 75, unit: "勺", ug: 15 },
  { name: "花生酱", cat: "油脂", kcal: 588, p: 25, c: 20, f: 50, unit: "勺", ug: 16 },
];
