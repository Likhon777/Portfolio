/*--------------------------------------------------------------
# Effects: custom cursor + hero water ripple (WebGL)
# Plain JS, no dependencies. Load AFTER main.js
--------------------------------------------------------------*/
(function () {
  "use strict";

  // Set to true if you want to honor the OS "reduce motion" setting (it switches both effects off).
  var RESPECT_REDUCED_MOTION = false;
  var reduceMotion = RESPECT_REDUCED_MOTION &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* =========================================================
     1) CUSTOM CURSOR  (dot + smooth ring + glowing trail)
     ========================================================= */
  (function cursor() {
    var finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (!finePointer || reduceMotion) return;

    var root = document.documentElement;
    var dot = document.createElement("div");
    var ring = document.createElement("div");
    var trail = document.createElement("canvas");
    dot.className = "cursor-dot";
    ring.className = "cursor-ring";
    trail.className = "cursor-trail";
    document.body.appendChild(trail);
    document.body.appendChild(ring);
    document.body.appendChild(dot);

    var ctx = trail.getContext("2d");
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    function resize() {
      trail.width = window.innerWidth * dpr;
      trail.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener("resize", resize);

    var mouse = { x: -100, y: -100 };
    var ringPos = { x: -100, y: -100 };
    var last = null;
    var particles = [];
    var started = false;

    function spawn(x, y) {
      particles.push({
        x: x + (Math.random() - 0.5) * 6,
        y: y + (Math.random() - 0.5) * 6,
        r: 3 + Math.random() * 5,
        life: 1,
        vx: (Math.random() - 0.5) * 0.6,
        vy: (Math.random() - 0.5) * 0.6
      });
      if (particles.length > 120) particles.shift();
    }

    document.addEventListener("mousemove", function (e) {
      mouse.x = e.clientX;
      mouse.y = e.clientY;

      if (!started) {
        started = true;
        ringPos.x = mouse.x;
        ringPos.y = mouse.y;
        root.classList.add("has-custom-cursor");
      }
      root.classList.add("cursor-visible");

      // fill the gap between events so the trail is continuous
      if (last) {
        var dx = mouse.x - last.x;
        var dy = mouse.y - last.y;
        var dist = Math.sqrt(dx * dx + dy * dy);
        var steps = Math.min(Math.floor(dist / 10), 6);
        for (var i = 1; i <= steps; i++) {
          spawn(last.x + (dx * i) / (steps + 1), last.y + (dy * i) / (steps + 1));
        }
      }
      spawn(mouse.x, mouse.y);
      last = { x: mouse.x, y: mouse.y };

      // hover / text-field states
      var t = e.target;
      var isField = t.closest && t.closest("input, textarea, select");
      var isLink =
        t.closest &&
        t.closest("a, button, label, .portfolio-wrap, #portfolio-flters li, .owl-dot, .icon-box");
      root.classList.toggle("cursor-text", !!isField);
      root.classList.toggle("cursor-hover", !!isLink && !isField);
    });

    document.addEventListener("mousedown", function () {
      root.classList.add("cursor-down");
    });
    document.addEventListener("mouseup", function () {
      root.classList.remove("cursor-down");
    });
    document.addEventListener("mouseleave", function () {
      root.classList.remove("cursor-visible");
    });
    document.addEventListener("mouseenter", function () {
      root.classList.add("cursor-visible");
    });

    function frame() {
      // dot sticks to the pointer, ring eases toward it
      ringPos.x += (mouse.x - ringPos.x) * 0.16;
      ringPos.y += (mouse.y - ringPos.y) * 0.16;
      dot.style.transform = "translate3d(" + mouse.x + "px," + mouse.y + "px,0)";
      ring.style.transform = "translate3d(" + ringPos.x + "px," + ringPos.y + "px,0)";

      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      for (var i = particles.length - 1; i >= 0; i--) {
        var p = particles[i];
        p.life -= 0.035;
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        p.x += p.vx;
        p.y += p.vy;
        var g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 2.2);
        g.addColorStop(0, "rgba(55,179,237," + p.life * 0.55 + ")");
        g.addColorStop(1, "rgba(20,157,221,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 2.2 * p.life + 1, 0, Math.PI * 2);
        ctx.fill();
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    console.log("[effects] cursor ready");
  })();

  /* =========================================================
     2) HERO WATER RIPPLE  (WebGL, distorts the hero image)
     ========================================================= */
  (function water() {
    var hero = document.getElementById("hero");
    if (!hero || reduceMotion) return;

    // Same image your CSS uses: url("../img/likhon-p.jpg") from assets/css/
    var IMAGE_SRC = "assets/img/likhon-p.jpg";
    var MAX_RIPPLES = 20;

    // ---------- WATER SETTINGS (change these numbers to taste) ----------
    var WATER = {
      displace: 0.010,    // how much the image bends      (0.005 very soft ... 0.035 strong)
      light: 0.22,        // brightness of the ripple crests (0 = none ... 0.8 strong)
      shadow: 0.05,       // darkness of the ripple troughs  (0 = none ... 0.2 strong)
      ambient: 0.0012,    // constant slow motion of the surface (0 = still)
      tint: 0.20,         // cool blue tint of the water     (0 = none ... 0.5)
      mouseRipple: 0.45,  // ripple strength when moving the mouse (0.3 ... 1.4)
      clickRipple: 0.9,   // ripple strength on click / tap
      dropEvery: 4000     // random raindrop every N milliseconds (0 = no raindrops)
    };
    // --------------------------------------------------------------------

    var canvas = document.createElement("canvas");
    canvas.className = "hero-water";
    var gl = canvas.getContext("webgl", { antialias: false, alpha: false });
    if (!gl) { console.warn("[effects] WebGL not available - water effect skipped"); return; }

    var vert =
      "attribute vec2 p; varying vec2 vUv;" +
      "void main(){ vUv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }";

    var frag = [
      "#ifdef GL_FRAGMENT_PRECISION_HIGH",
      "precision highp float;",
      "#else",
      "precision mediump float;",
      "#endif",
      "varying vec2 vUv;",
      "uniform sampler2D uTex;",
      "uniform vec2 uRes;",
      "uniform vec2 uImg;",
      "uniform float uAlignX;",
      "uniform float uTime;",
      "uniform vec4 uR[" + MAX_RIPPLES + "];", // x, y, birthTime, strength
      "",
      "vec2 coverUv(vec2 uv){",
      "  float rc = uRes.x / uRes.y;",
      "  float ri = uImg.x / uImg.y;",
      "  vec2 s = rc > ri ? vec2(1.0, ri / rc) : vec2(rc / ri, 1.0);",
      "  vec2 a = vec2(uAlignX, 0.5);",
      "  return (uv - a) * s + a;",
      "}",
      "",
      "void main(){",
      "  vec2 aspect = vec2(uRes.x / uRes.y, 1.0);",
      "  vec2 uv = vUv;",
      "  vec2 off = vec2(0.0);",
      "  float h = 0.0;",
      "",
      "  // calm ambient swell",
      "  float amb = sin(uv.x * 14.0 + uTime * 0.8) * cos(uv.y * 11.0 - uTime * 0.6);",
      "  off += vec2(amb, sin(uv.y * 16.0 + uTime * 0.9)) * " + WATER.ambient.toFixed(5) + ";",
      "  h += amb * 0.06;",
      "",
      "  for (int i = 0; i < " + MAX_RIPPLES + "; i++) {",
      "    vec4 r = uR[i];",
      "    float age = uTime - r.z;",
      "    if (age > 0.0 && age < 4.5) {",
      "      vec2 d = (uv - r.xy) * aspect;",
      "      float dist = length(d);",
      "      float x = dist - age * 0.32;",
      "      float wave = sin(x * 52.0) * exp(-abs(x) * 10.0)",
      "                 * exp(-age * 0.9) * r.w / (1.0 + dist * 3.0);",
      "      off += (d / (dist + 0.0001)) * wave * " + WATER.displace.toFixed(5) + ";",
      "      h += wave;",
      "    }",
      "  }",
      "",
      "  vec3 col = texture2D(uTex, clamp(coverUv(uv + off), 0.001, 0.999)).rgb;",
      "  col += vec3(0.45, 0.78, 1.0) * clamp(h, 0.0, 1.0) * " + WATER.light.toFixed(3) + ";",
      "  col -= clamp(-h, 0.0, 1.0) * " + WATER.shadow.toFixed(3) + ";",
      "  col = mix(col, col * vec3(0.92, 1.0, 1.06), " + WATER.tint.toFixed(3) + ");",
      "  gl_FragColor = vec4(col, 1.0);",
      "}"
    ].join("\n");

    function compile(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.warn("Water shader:", gl.getShaderInfoLog(s));
        return null;
      }
      return s;
    }

    var vs = compile(gl.VERTEX_SHADER, vert);
    var fs = compile(gl.FRAGMENT_SHADER, frag);
    if (!vs || !fs) { console.warn("[effects] water: shader failed to compile"); return; }

    var prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn("[effects] water: shader link failed"); return; }
    gl.useProgram(prog);

    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    var u = {
      tex: gl.getUniformLocation(prog, "uTex"),
      res: gl.getUniformLocation(prog, "uRes"),
      img: gl.getUniformLocation(prog, "uImg"),
      alignX: gl.getUniformLocation(prog, "uAlignX"),
      time: gl.getUniformLocation(prog, "uTime"),
      r: gl.getUniformLocation(prog, "uR")
    };

    var ripples = new Float32Array(MAX_RIPPLES * 4);
    for (var i = 0; i < MAX_RIPPLES; i++) ripples[i * 4 + 2] = -1000;
    var rIndex = 0;
    var t0 = performance.now();
    function now() {
      return (performance.now() - t0) / 1000;
    }

    function addRipple(x, y, strength) {
      var o = rIndex * 4;
      ripples[o] = x;
      ripples[o + 1] = y;
      ripples[o + 2] = now();
      ripples[o + 3] = strength;
      rIndex = (rIndex + 1) % MAX_RIPPLES;
    }

    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      var w = Math.max(1, Math.floor(hero.clientWidth * dpr));
      var h = Math.max(1, Math.floor(hero.clientHeight * dpr));
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
      gl.uniform2f(u.res, w, h);
      // CSS uses "right center" on small screens, "center center" otherwise
      gl.uniform1f(u.alignX, window.innerWidth <= 768 ? 1.0 : 0.5);
    }

    var running = false;
    var visible = true;
    var ready = false;

    function draw() {
      if (!running) return;
      gl.uniform1f(u.time, now());
      gl.uniform4fv(u.r, ripples);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      requestAnimationFrame(draw);
    }
    function updateRunning() {
      var should = ready && visible && !document.hidden;
      if (should && !running) {
        running = true;
        requestAnimationFrame(draw);
      } else if (!should) {
        running = false;
      }
    }

    // ---- interaction ----
    var lastRipple = { x: -999, y: -999, t: 0 };
    function toUv(e) {
      var rect = hero.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left) / rect.width,
        y: 1 - (e.clientY - rect.top) / rect.height,
        px: e.clientX,
        py: e.clientY
      };
    }
    hero.addEventListener("pointermove", function (e) {
      var p = toUv(e);
      var dx = p.px - lastRipple.x;
      var dy = p.py - lastRipple.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var t = performance.now();
      if (dist > 24 && t - lastRipple.t > 30) {
        var speed = dist / Math.max(t - lastRipple.t, 16);
        addRipple(p.x, p.y, Math.min(WATER.mouseRipple + speed * 0.2, WATER.mouseRipple * 1.6));
        lastRipple = { x: p.px, y: p.py, t: t };
      }
    });
    hero.addEventListener("pointerdown", function (e) {
      var p = toUv(e);
      addRipple(p.x, p.y, WATER.clickRipple); // click / tap = splash
    });

    // gentle raindrops so it feels alive even without the mouse
    if (WATER.dropEvery > 0) setInterval(function () {
      if (running) addRipple(0.1 + Math.random() * 0.8, 0.1 + Math.random() * 0.8, 0.4);
    }, WATER.dropEvery);

    // pause when hero is off-screen or tab hidden
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        updateRunning();
      }).observe(hero);
    }
    document.addEventListener("visibilitychange", updateRunning);
    window.addEventListener("resize", resize);

    // ---- load the hero image as a texture ----
    // Use the SAME image the CSS shows, so the path can never be wrong.
    function heroImageUrl() {
      var bg = window.getComputedStyle(hero).backgroundImage || "";
      var m = /url\((['"]?)(.*?)\1\)/.exec(bg);
      return m && m[2] ? m[2] : IMAGE_SRC;
    }

    var srcUrl = heroImageUrl();
    var img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = function () {
      try {
        // shrink very large photos so the GPU accepts them
        var limit = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048, 2048);
        var w = img.naturalWidth;
        var h = img.naturalHeight;
        var scale = Math.min(1, limit / Math.max(w, h));
        var source = img;
        if (scale < 1) {
          var c = document.createElement("canvas");
          c.width = Math.round(w * scale);
          c.height = Math.round(h * scale);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          source = c;
          w = c.width;
          h = c.height;
        }

        var tex = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.uniform1i(u.tex, 0);
        gl.uniform2f(u.img, w, h);
      } catch (err) {
        console.warn("[effects] water: could not use the image as a texture -", err && err.name, err && err.message);
        return;
      }

      hero.insertBefore(canvas, hero.firstChild);
      resize();
      addRipple(0.5, 0.5, WATER.clickRipple); // welcome ripple on load
      ready = true;
      updateRunning();
      console.log("[effects] water ready (" + srcUrl + ")");
    };
    img.onerror = function () {
      if (location.protocol === "file:") {
        console.warn("[effects] water: browsers block WebGL images on file:// pages. Open the site through a local server (VS Code Live Server) or upload it to Netlify.");
      } else {
        console.warn("[effects] water: could not load image " + srcUrl + " (check the file name/path)");
      }
    };
    img.src = srcUrl;
  })();
})();
