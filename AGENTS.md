# TerryPet 项目规则入口

开始工作前先阅读并遵循 [doc/AGENTS.md](doc/AGENTS.md) 中的项目规则。

## PowerShell 字符串查找
- 用单引号字面量向 .IndexOf() 等方法传入含单引号的源码时，内部单引号需写两次，例如 .IndexOf('el(''farther'')')。多行源码优先用单引号 here-string。

## PowerShell 外部程序输出
- 只查看外部程序输出的开头时，先用变量接收完整输出，再对变量使用 Select-Object -First，例如 $results = node --test tests/example.test.js，随后 $results | Select-Object -First 3。直接把仍在输出的程序接到 Select-Object -First 可能提前关闭管道，导致 Node.js 报 EPIPE。
