# Provenance and licences

The bot in this folder is not an original design. It is a TypeScript port of an
existing tetris AI stack, chosen because the previous hand-rolled AI in this game
was weaker than the state of the art.

## MisaMino — the engine

`field.ts`, `gems.ts`, `genmove.ts`, `evaluate.ts` and `search.ts` are line-by-line
ports of the C++ engine in [mat1jaczyyy/MisaMinoNET](https://github.com/mat1jaczyyy/MisaMinoNET)
(`gamepool.h`, `tetris_gem.*`, `genmove.cpp`, `tetris_ai.cpp`). That engine is
distributed as **"Copyleft by Misakamm"**. Because this is a derived work, the
port carries the same copyleft: it is not MIT/Apache and cannot be relicensed
without the original author's permission. `sfinder` (the perfect-clear searcher
that ships alongside MisaMino) was **not** ported.

## Zetris — the bot around it

`params.ts`, `index.ts` and the way the game feeds the search (`App.tsx`) follow
[ZetrisAI/Zetris](https://github.com/ZetrisAI/Zetris): which state is passed to
the engine, how Previews / Intelligence / Speed map onto search settings, the
style presets, and the decision → placement hand-off.

```
BSD 3-Clause License

Copyright (c) 2018 - 2021, mat1jaczyyy
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```
