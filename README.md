# Pacman

A simple Pac-Man game — available in two flavours:

1. **Original** — `assign10.cpp`, a C++/OpenGL (GLUT) desktop version by Patricia Terol.
2. **Web clone** — `web/`, a browser port that runs with no build step or dependencies.

![pacmanss1](https://cloud.githubusercontent.com/assets/13501499/8998702/20edfafc-3731-11e5-87c3-724d257d680b.PNG)
![pacmanss2](https://cloud.githubusercontent.com/assets/13501499/8998704/250b1ff2-3731-11e5-84e5-c8e1967453cd.PNG)

## Play the web version

No installation required — just open the file in a browser:

```bash
# from the repo root
open web/index.html          # macOS
xdg-open web/index.html      # Linux
# or simply double-click web/index.html
```

Optionally serve it (any static server works):

```bash
cd web && python3 -m http.server 8000
# then visit http://localhost:8000
```

### Controls

| Key | Action |
| --- | --- |
| `W` `A` `S` `D` / Arrow keys | Move Pac-Man |
| `Space` | Start / restart |

Eat all 106 pellets to win. Touching a ghost costs a life (you start with 3).
Grab a flashing **power pellet** to turn the ghosts blue for a few seconds — eat
them while they're frightened for bonus points.

## How the C++ game maps to the web

The web port lives in `web/` (`index.html`, `style.css`, `game.js`). It is a
faithful re-implementation rather than a transpile:

| Original C++ / GLUT | Web equivalent |
| --- | --- |
| GLUT window + `glOrtho(0,750,750,0)` | HTML `<canvas>` + 2D context |
| `glRectf` / `glBegin(GL_LINES)` shapes | `ctx.fillRect`, `ctx.arc`, paths |
| `glutIdleFunc(display)` loop | `requestAnimationFrame` |
| `glutKeyboardFunc` (WASD) | `keydown` / `keyup` listeners |
| `bitmap[15][15]` collision grid | `STORED` maze array (ported verbatim) |
| `food` deque, four monsters | pellet map + ghost objects |

The 15×15 maze, the four ghost colours (cyan, red, magenta, orange) and their
start positions come straight from the original. Movement was rewritten as
proper tile-aligned motion, and classic touches were added: power pellets,
frightened ghosts, lives and start/win/lose screens.

## Build the original C++ version

Requires OpenGL + GLUT (the source uses `<windows.h>`, so it targets Windows):

```bash
g++ assign10.cpp -o pacman -lglut -lGL -lGLU
```
