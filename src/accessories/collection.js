// Each entry supplies its swatches and the two-tone silhouette in the picker.
function piece(label,fields,colors,body,trim,detail) {
  const paths=[body,trim,detail].map((d,i)=>d?'<path fill="var(--c'+i+')" d="'+d+'"/>':'').join('');
  return {label,fields:fields.split(' '),colors:colors.split(' ').map(h=>'#'+h),paths};
}

export const hats={
  parting:piece('中分假发','发色 挑染','353440 898a9b','M34 13C23 2 2 14 9 43Q25 40 34 20Q43 40 59 43C66 14 45 2 34 13Z','M14 28Q15 12 30 15ZM54 28Q53 12 38 15Z'),
  greenBud:piece('绿芽','茎脉 叶片','697336 a5b464','M32 51Q30 34 35 27L45 17L47 20L37 31Q34 35 36 51Z','M30 34Q11 36 5 17Q25 11 30 34ZM37 26Q36 6 63 5Q62 27 37 26Z'),
  sprout:piece('发芽了','叶片 嫩芽','62b771 c3e872','M33 45V30Q10 31 7 12Q33 8 35 29L36 45Z','M35 31Q34 8 60 9Q57 30 35 31Z'),
  egg:piece('荷包蛋','蛋白 蛋黄','fffdf1 ffb92f','M7 32Q4 18 21 20Q33 6 45 19Q65 19 60 34Q49 46 31 42Q12 48 7 32Z','M22 29A12 12 0 1 1 46 29A12 8 0 0 1 22 29'),
  citrus:piece('大吉大利','橘子 叶片','ff9c39 449963','M13 29A21 17 0 1 0 55 29A21 17 0 1 0 13 29','M32 14Q40 1 53 7Q43 19 32 14Z'),
  mushroom:piece('蘑菇帽','菌盖 圆点','e75150 fff0cc','M5 32Q8 5 34 6Q60 5 63 32Q34 41 5 32Z','M25 37H43L45 49H23ZM28 17a6 6 0 1 0 12 0a6 6 0 1 0-12 0M12 27a4 4 0 1 0 8 0a4 4 0 1 0-8 0M48 27a4 4 0 1 0 8 0a4 4 0 1 0-8 0'),
  chef:piece('大厨帽','帽身 帽边','fffefa e07451','M17 45V32C-3 29 9 7 23 13Q34 0 45 13C59 7 71 29 51 32V45Z','M17 37H51V45H17Z'),
  party:piece('派对尖帽','帽身 绒球','9c84ee ffd255','M13 45L34 8L55 45Z','M28 9a6 6 0 1 0 12 0a6 6 0 1 0-12 0M20 33L43 24L47 31L15 41Z'),
  beret:piece('画家贝雷','帽身 帽沿','ce525b 73364b','M6 30Q6 12 35 12Q64 7 62 24Q62 36 13 40Z','M13 35L56 29L55 37L15 43ZM31 12L29 6H36L37 12Z'),
  halo:piece('天使光环','光圈 星芒','ffce44 fff7bf','M5 28a29 11 0 1 0 58 0a29 11 0 1 0-58 0M13 28a21 5 0 1 1 42 0a21 5 0 1 1-42 0','M50 4L53 13L61 16L53 19L50 28L47 19L39 16L47 13Z'),
  horns:piece('小恶魔角','尖角 角尖','b53346 4d2e52','M11 14Q6 46 28 41Q24 28 11 14ZM57 14Q62 46 40 41Q44 28 57 14Z','M11 9L10 23L18 20ZM57 9L58 23L50 20Z'),
  antenna:piece('外星天线','支架 信号球','438f88 c2ef64','M13 15H17L30 40H38L51 15H55L42 46H26Z','M6 14a9 9 0 1 0 18 0a9 9 0 1 0-18 0M44 14a9 9 0 1 0 18 0a9 9 0 1 0-18 0'),
  propeller:piece('螺旋桨','帽身 桨叶','49a6e0 f26452','M10 43Q13 22 32 22V13H36V22Q55 22 58 43Z','M34 13C1 30 1 0 34 13C67 0 67 30 34 13')
};
export const pendants={
  tie:piece('打工领带','领带 条纹','4967ac ffd973','M26 6H42L38 16L44 41L34 50L24 41L30 16Z','M27 30L40 23L41 30L25 37Z'),
  fish:piece('小鱼干','挂绳 鱼身','3e898c 9de2dc','M10 9Q34 24 58 9Q34 36 10 9Z','M44 29Q20 9 10 32Q20 52 44 35L57 43V20Z'),
  medal:piece('冠军奖牌','缎带 金牌','e76251 ffc733','M13 5H24L34 24L44 5H55L40 34H28Z','M21 37a13 13 0 1 0 26 0a13 13 0 1 0-26 0'),
  scarf:piece('冬日围巾','围巾 流苏','e65255 fff0c4','M12 12Q34 20 56 12L59 26Q48 32 43 30L55 45L39 49L33 30Q17 31 9 26Z','M38 44L52 40L55 45L39 49Z'),
  jersey:piece('篮球背带','背带 球衣 篮球','f7f6ee 292831 f39032','M13 6H23L27 27H41L45 6H55L52 48H16Z','M15 23H53V49H15Z','M31 35a10 10 0 1 0 20 0a10 10 0 1 0-20 0'),
  carrot:piece('萝卜挂坠','叶片 萝卜','50a272 ff9136','M34 22Q8 10 23 8L32 14Q34 0 38 12Q58 3 40 22Z','M23 23Q33 14 45 23Q42 44 31 50Z')
};
export const masks={
  patch:piece('海盗眼罩','皮革 铆钉','393441 f8c04b','M6 8L62 34L61 39L48 33Q32 48 27 24L5 13Z','M34 29a4 4 0 1 0 8 0a4 4 0 1 0-8 0'),
  blush:piece('害羞脸','腮红 雀斑','fa878a ffe3d4','M5 32a10 6 0 1 0 20 0a10 6 0 1 0-20 0M43 32a10 6 0 1 0 20 0a10 6 0 1 0-20 0','M10 30h3v3h-3ZM48 30h3v3h-3Z'),
  moustache:piece('八字胡','胡子 鼻尖','50362d cf7b56','M34 24C19 9 19 39 5 26Q8 46 34 32Q60 46 63 26C49 39 49 9 34 24Z','M29 21a5 4 0 1 0 10 0a5 4 0 1 0-10 0'),
  visor:piece('赛博目镜','外壳 光带','373854 57e9ff','M5 16H63L59 38H9Z','M10 23H58V30H10Z')
};
export const collection={...hats,...pendants,...masks};
