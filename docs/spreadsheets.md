# 工作簿

在起始页打开「河岸街区 · 建设清单」即可试用。新建空白工作簿不会插入示例图表。

![Scoop Office 网页版的人民币格式、选区统计与预算柱形图](sheet-web.png)

## 编辑和验证

1. 在左上方名称框输入 `D3:E8` 并回车。状态栏给出数值的平均值与合计，计数包括非空文本。在「数字」里选人民币，或输入 `¥#,##0.00;(¥#,##0.00);-`。原始值不变。选「单元格」可设置边框、换行、缩小适应、缩进和垂直对齐。双击行列分隔线自动调整尺寸。
2. 选中 B10，输入 `=SUMIF(F3:F8,"已确认",E3:E8)`，确认后结果为 59,040。把 C3 从 12 改为 20，E3 更新为 33,600，B10 为 72,480，右侧图表随数据变化。撤销一次可恢复原数量、公式结果和图表。
3. 在一个空白单元格输入 `=SUM(`，拖选 E3 到 E8，补上右括号并回车。可用 Esc 取消编辑。网页端在单元格引用后按 F4 切换相对、绝对与混合引用。用「公式」中的向下、向右填充或 Ctrl / ⌘ 加 D、R，从选区首行或首列复制内容和样式。填充时相对轴平移，固定轴保留。合并区域需先取消合并。
4. 选中 C2:D8，打开「图表」并选折线图。点按图表后可切换图种、改标题、显示或隐藏图例、拖动和删除。点按单元格返回数据编辑。选中图表时再次选择图种会替换该图表的类型。图表工具会尝试从首行识别系列名、从第一列识别分类。饼图和圆环图的预览使用首个数值系列。
5. 在 A11 输入 `=SEQUENCE(2,2,3,2)`。输出区域为 A11:B12，B12 的值为 9。在 A14 输入 `=SUM(A11#)`，结果为 24。修改溢出区应从 A11 开始。清除 A11 后子格会随之清空。
6. 选中 E3:E8，在「条件格式」里选择数据条，或使用公式 `=E3>15000`。第二条规则使用选区首格作基准。选中含列标题的 A2:E8，在「数据」创建透视表。新的工作表保留数据源，改动源数据之后选择「刷新」更新汇总。
7. 在「工作表」重命名、复制、移动或删除工作表，也可以双击底部标签重命名。插入行列的数量与选区高度或宽度相同。撤销会同时恢复单元格和公式引用。
8. 选中不含标题的 A3:F8，按选区第一列排序。升序时数值在文字前面，降序时文字在数值前面，空白始终排在末尾。文字比较忽略 ASCII 字母大小写，相同键的行保留原顺序。排序和填充会同步移动公式的相对引用，选区不能与合并区域或动态数组重叠。
9. 另存 XLSX 后重新打开，核对格式、公式和图表。只读模式允许浏览、定位及复制，不能写入、填充或修改图表。

## 计算与协作

桌面和浏览器使用同一个 Scoop 计算引擎。可用 `=SUBTOTAL(109,E3:E8)` 排除隐藏行，用 `=GROUPBY(B3:B8,E3:E8,SUM,0,0)` 按区域求和，用 `=PIVOTBY(A3:A8,F3:F8,E3:E8,SUM,0,0,1,0)` 按项目和状态展开。支持统计分布、假设检验、回归、矩阵、复数、计量单位、债券付息与折旧等计算。参见 [函数说明与限制](../vendor/scoop-text/src/scoop.office.xlsx/README.md)。

`TODAY()` 和 `NOW()` 依据设备的本地时间及工作簿的 1900 或 1904 日期系统计算。同一笔编辑的单元格、公式和工作稿快照共用一次取时。跨午夜接受建议时按审批时刻重算。重试已成功的请求会返回原回执。

[区域事务](editor-transactions.md)使用稳定工作表标识。建议可一起修改公式、样式和数值，审批时重新检查被引用的输入。排序、行列调整等结构变化后须重新读取。

## 格式和公式

| 分类 | 已支持的常用功能 |
| --- | --- |
| 输入 | 数字、百分比、布尔、ISO 日期、以单引号开头的原样文本。先设文本格式可保留编号和以等号开头的文字 |
| 显示 | 字体和颜色、四边框线、水平与垂直对齐、常用货币与百分比、小数和千分位、科学记数、日期、时间、1900 与 1904 日期系统 |
| 引用 | A1、绝对与混合引用、带引号的工作表名、区域、整行与整列、跨表引用 |
| 运算 | 算术、百分比、幂、比较、文本拼接、括号 |
| 汇总和条件 | SUM、PRODUCT、SUMPRODUCT、AVERAGE、MIN、MAX、MEDIAN、LARGE、SMALL、COUNT、COUNTA、COUNTBLANK、SUMIF(S)、COUNTIF(S)、AVERAGEIF(S) |
| 判断和查找 | IF、IFERROR、IFNA、AND、OR、NOT、ISBLANK、ISNUMBER、ISTEXT、ISERROR、VLOOKUP、HLOOKUP、XLOOKUP、INDEX、MATCH |
| 数学 | ABS、INT、PI、MOD、POWER、SQRT、ROUND、ROUNDDOWN、ROUNDUP |
| 文本与日期 | LEN、LEFT、RIGHT、MID、TRIM、LOWER、UPPER、CONCAT、CONCATENATE、VALUE、TEXT、DATE、TIME、TODAY、NOW、YEAR、MONTH、DAY |
| 动态数组 | SEQUENCE、FILTER、SORT、SORTBY、UNIQUE、HSTACK、VSTACK、TAKE、DROP、CHOOSECOLS、CHOOSEROWS、TRANSPOSE、TEXTSPLIT、LET、LAMBDA、MAP、BYROW、BYCOL、SCAN、REDUCE、MAKEARRAY |
| 分析 | 条件格式、升降序排序、单行字段、单列字段与单值字段的透视表 |
| 财务、统计与工程 | PMT、IPMT、PPMT、NPV、IRR、XIRR、XNPV、RATE、STDEV.S、NORM.DIST、BINOM.DIST、POISSON.DIST、CORREL、FORECAST.LINEAR、BASE、DECIMAL、BITAND |
| 图表 | 柱形、条形、折线、面积、饼图、圆环、散点、雷达和组合。XLSX 保存为可编辑图表，包含系列公式和数据缓存 |

## 实现边界

- [共享表格库](../vendor/scoop-text/src/scoop.office.xlsx/README.md)管理 XLSX 结构、样式、图表、日期序列、数字格式和公式引用移位。桌面和网页同步调用 [WorkbookCells](../vendor/scoop-text/src/scoop.office.editing/src/workbook_cells.scoop) 处理输入、清除、填充和排序，通过 [WorkbookPort](../vendor/scoop-text/src/scoop.office.editing/src/workbook_port.scoop) 校验区域权限、请求编号和审批。网页通过 Wasm 调用这些接口。
- 原生编辑器通过稀疏坐标索引更新派生结果。网页每次记录编辑时将工作稿快照交给 Wasm 工作线程。会话、修订号和取样时间一致时，重绘直接取回已计算的显示结果。找不到对应快照时会发送计算所需的数据。切换文档和后续编辑会使旧的异步响应失效。保存时按当前快照重算。超大工作簿仍有序列化和重算开销。
- 批量格式、粘贴、填充和单次图表修改分别作为一次编辑进入撤销历史。自动识别日期和百分比时，数值与建议格式同步撤销。网页端用 JavaScript 处理界面和图表预览，文档里的公式不会作为 JavaScript 执行。
- 日期识别只自动处理明确的 `yyyy-mm-dd`。完整自定义格式语法、图标集、区域设置相关的文字和货币样式、复杂边框线型与旋转文字不保证视觉一致。换行后如果已有行高不足，请双击行边界调整。
- Excel 的函数集仍未全部覆盖。外部工作簿链接、工作簿级命名函数、复杂查找模式和迭代求解尚未实现。条件公式按当前工作表的非空单元格判断。透视表暂不支持多级分组、多个值字段和切片器。未知函数和超过计算预算的公式沿用导入缓存，结果可能过时。空白新公式没有可用缓存时可显示公式文本。
- XLSX 的图表往返是本轮验证目标。组合图默认最后一个系列使用折线。堆叠系列的精确外观、辅助坐标轴、趋势线、主题和外部数据连接没有完整还原。较大的系列在预览时可能抽样。XLS、ODS、ET 的样式、公式和图表转换能力仍取决于各自的文件适配层。重要文件应保留原件。

## 回归入口

在仓库根目录执行 `python3 scripts/native.py --test`。构建网页后使用 `node app/web/check.mjs build/web` 核对 Wasm 文件往返及公式结果，`npm run browser` 验证真实 Chrome 交互。共享库有[公式与格式测试](../vendor/scoop-text/src/scoop.office.xlsx/tests)和[稀疏编辑与端口测试](../vendor/scoop-text/src/scoop.office.editing/tests/workbook_cells.scoop)。[桌面用例](../app/native/tests/sheet/revisions.scoop)与[网页用例](../app/web/tests/calculate.mjs)覆盖本地午夜和审批过期，[浏览器用例](../app/web/tests/sheet-drag.mjs)覆盖跨来源撤销与样式依赖。
