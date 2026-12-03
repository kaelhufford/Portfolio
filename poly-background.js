const backgroundCanvas = document.querySelector('.poly-background');
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
const gl = backgroundCanvas.getContext('webgl', { antialias: false });

if (gl) {
	startBackground();
}

function startBackground() {
	const vertexSource = `
		attribute vec2 position;
		void main() {
			gl_Position = vec4(position, 0.0, 1.0);
		}
	`;
	const fragmentSource = `
		#ifdef GL_FRAGMENT_PRECISION_HIGH
		precision highp float;
		#else
		precision mediump float;
		#endif

		uniform vec2 resolution;
		uniform float time;
		uniform float viewportWidth;
		uniform vec3 cursorLight;

		vec2 siteOffset(vec2 cell) {
			vec2 phase = vec2(dot(cell, vec2(2.31, 4.17)), dot(cell, vec2(3.73, -2.59)));
			return 0.5 + 0.22 * sin(phase + time * vec2(0.8, 0.65));
		}

		void main() {
			vec2 grid = (gl_FragCoord.xy - resolution * 0.5)
				/ min(resolution.x, resolution.y) * 4.8;
			grid.x += 0.26 * grid.y;

			vec2 cell = floor(grid);
			vec2 local = fract(grid);
			float nearestDistance = 9.0;
			vec2 nearestCell = cell;
			vec2 nearestSite = vec2(0.5);
			for (int y = -1; y <= 1; y++) {
				for (int x = -1; x <= 1; x++) {
					vec2 neighbor = vec2(float(x), float(y));
					vec2 candidateCell = cell + neighbor;
					vec2 site = neighbor + siteOffset(candidateCell);
					vec2 difference = site - local;
					float distanceSquared = dot(difference, difference);
					if (distanceSquared < nearestDistance) {
						nearestDistance = distanceSquared;
						nearestCell = candidateCell;
						nearestSite = site;
					}
				}
			}

			vec2 tilt = sin(nearestCell * mat2(2.1, 3.8, -4.1, 2.9) + time);
			vec3 normal = normalize(vec3(tilt * 0.65, 1.0));
			vec3 lightDirection = normalize(vec3(-0.75, 0.5 + 0.2 * sin(time), 0.85));
			float light = clamp(dot(normal, lightDirection), 0.0, 1.0);
			vec3 deepTeal = vec3(0.12, 0.40, 0.39);
			vec3 seafoam = vec3(0.76, 0.89, 0.80);
			vec3 paper = vec3(0.961, 0.965, 0.933);
			vec3 facet = mix(deepTeal, seafoam, light);
			facet += vec3(0.12, 0.10, 0.045) * pow(light, 9.0);
			facet += 0.08 * dot(local - nearestSite, normalize(vec2(-1.0, 0.7)));

			vec2 cursorOffset = (gl_FragCoord.xy - cursorLight.xy * resolution)
				/ min(resolution.x, resolution.y);
			float glow = 1.0 - smoothstep(0.02, 0.36, length(cursorOffset));
			float reflection = glow * cursorLight.z * (0.16 + 0.24 * light);
			facet = mix(facet, vec3(0.94, 1.0, 0.88), reflection);

			// Keep the facets soft under the text and bring out their color at the edges.
			float centerDistance = abs(gl_FragCoord.x - resolution.x * 0.5);
			float contentHalfWidth = resolution.x * min(0.43, 352.0 / viewportWidth);
			float edge = smoothstep(contentHalfWidth * 0.82, resolution.x * 0.5, centerDistance);
			gl_FragColor = vec4(mix(paper, facet, 0.11 + 0.74 * edge), 1.0);
		}
	`;

	const vertex = compileShader(gl.VERTEX_SHADER, vertexSource);
	const fragment = compileShader(gl.FRAGMENT_SHADER, fragmentSource);
	if (!vertex || !fragment) return;

	const program = gl.createProgram();
	gl.attachShader(program, vertex);
	gl.attachShader(program, fragment);
	gl.linkProgram(program);
	gl.deleteShader(vertex);
	gl.deleteShader(fragment);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;

	gl.useProgram(program);
	const buffer = gl.createBuffer();
	gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
	const position = gl.getAttribLocation(program, 'position');
	gl.enableVertexAttribArray(position);
	gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

	const resolution = gl.getUniformLocation(program, 'resolution');
	const time = gl.getUniformLocation(program, 'time');
	const viewportWidth = gl.getUniformLocation(program, 'viewportWidth');
	const cursorLight = gl.getUniformLocation(program, 'cursorLight');
	const pointer = { x: 0.5, y: 0.5, active: false };
	const highlight = { x: 0.5, y: 0.5, opacity: 0 };
	let frame;
	let lastDraw;

	function draw(now) {
		const reducedMotion = motionPreference.matches;
		if (reducedMotion || lastDraw === undefined || now - lastDraw >= 1000 / 30) {
			const elapsed = Math.min(now - (lastDraw ?? now), 50);
			const ease = 1 - Math.exp(-elapsed / 115);
			highlight.x += (pointer.x - highlight.x) * ease;
			highlight.y += (pointer.y - highlight.y) * ease;
			highlight.opacity += (Number(pointer.active) - highlight.opacity) * ease;
			gl.uniform3f(cursorLight, highlight.x, highlight.y, reducedMotion ? 0 : highlight.opacity);
			gl.uniform1f(time, reducedMotion ? 0 : now * 0.00018);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			lastDraw = now;
		}
		if (!reducedMotion) frame = requestAnimationFrame(draw);
	}

	function refresh() {
		cancelAnimationFrame(frame);
		// Match display pixels where possible, with a cap for very large screens.
		const scale = Math.min(devicePixelRatio, 2, 2560 / Math.max(innerWidth, innerHeight));
		backgroundCanvas.width = Math.max(1, Math.round(innerWidth * scale));
		backgroundCanvas.height = Math.max(1, Math.round(innerHeight * scale));
		gl.viewport(0, 0, backgroundCanvas.width, backgroundCanvas.height);
		gl.uniform2f(resolution, backgroundCanvas.width, backgroundCanvas.height);
		gl.uniform1f(viewportWidth, innerWidth);
		lastDraw = undefined;
		draw(performance.now());
	}

	window.addEventListener('pointermove', (event) => {
		if (event.pointerType !== 'mouse' || motionPreference.matches) return;
		pointer.x = event.clientX / innerWidth;
		pointer.y = 1 - event.clientY / innerHeight;
		if (highlight.opacity < 0.01) {
			highlight.x = pointer.x;
			highlight.y = pointer.y;
		}
		pointer.active = true;
	}, { passive: true });

	function fadeHighlight() {
		pointer.active = false;
	}

	document.documentElement.addEventListener('pointerleave', fadeHighlight);
	window.addEventListener('blur', fadeHighlight);
	window.addEventListener('resize', refresh);
	motionPreference.addEventListener('change', () => {
		fadeHighlight();
		highlight.opacity = 0;
		refresh();
	});
	refresh();
}

function compileShader(type, source) {
	const shader = gl.createShader(type);
	gl.shaderSource(shader, source);
	gl.compileShader(shader);
	if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
	gl.deleteShader(shader);
	return null;
}
