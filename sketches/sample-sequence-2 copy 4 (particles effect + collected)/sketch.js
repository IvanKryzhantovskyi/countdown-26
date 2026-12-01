
window.addEventListener('load', () => {

  const canvas = document.createElement('canvas');
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d', {
    willReadFrequently: true
  });

  document.body.style.margin = '0';
  document.body.style.padding = '0';
  document.body.style.overflow = 'hidden';
  document.body.style.background = '#111';

  canvas.style.display = 'block';

  const mouse = {
    x: -1000,
    y: -1000,
    radius: 120
  };

  class Particle {
    constructor(effect, x, y, color) {
      this.effect = effect;

      this.originX = x;
      this.originY = y;

      this.x = Math.random() * effect.canvasWidth;
      this.y = Math.random() * effect.canvasHeight;

      this.scatterX = Math.random() * effect.canvasWidth;
      this.scatterY = Math.random() * effect.canvasHeight;

      this.color = color;
      this.size = 3;

      this.vx = 0;
      this.vy = 0;

      this.friction = 0.88;
      this.ease = 0.025;
    }

    update() {
      const progress = this.effect.scrollProgress;

      const targetX =
        this.scatterX +
        (this.originX - this.scatterX) * progress;

      const targetY =
        this.scatterY +
        (this.originY - this.scatterY) * progress;

      // Взаимодействие с курсором
      const dx = mouse.x - this.x;
      const dy = mouse.y - this.y;

      const distance = dx * dx + dy * dy;

      if (
        distance < mouse.radius * mouse.radius &&
        distance > 0
      ) {
        const dist = Math.sqrt(distance);
        const force = (mouse.radius - dist) / mouse.radius;
        const angle = Math.atan2(dy, dx);

        this.vx -= Math.cos(angle) * force * 5;
        this.vy -= Math.sin(angle) * force * 5;
      }

      // movement towards the target position
      this.vx += (targetX - this.x) * this.ease;
      this.vy += (targetY - this.y) * this.ease;

      this.vx *= this.friction;
      this.vy *= this.friction;

      this.x += this.vx;
      this.y += this.vy;
    }

    draw() {
      this.effect.context.fillStyle = this.color;

      this.effect.context.fillRect(
        this.x,
        this.y,
        this.size,
        this.size
      );
    }
  }

  class Effect {
    constructor(context, width, height) {
      this.context = context;

      this.canvasWidth = width;
      this.canvasHeight = height;

      this.particles = [];
      this.gap = 3;

      // initial state (0 — scattered, 1 — collected)
      this.scrollProgress = 0;
      this.targetScroll = 0;

      this.createText();
    }

    createText() {
      const ctx = this.context;

      ctx.clearRect(
        0,
        0,
        this.canvasWidth,
        this.canvasHeight
      );

      const fontSize = Math.min(
        this.canvasWidth * 0.65,
        this.canvasHeight * 0.85,
        600
      );

      ctx.font = `bold ${fontSize}px Arial`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const gradient = ctx.createLinearGradient(
        0,
        0,
        this.canvasWidth,
        this.canvasHeight
      );

      gradient.addColorStop(0.2, 'red');
      gradient.addColorStop(0.5, 'magenta');
      gradient.addColorStop(0.8, 'yellow');

      ctx.fillStyle = gradient;

      ctx.fillText(
        '2',
        this.canvasWidth / 2,
        this.canvasHeight / 2
      );

      this.convertToParticles();
    }

    convertToParticles() {
      this.particles = [];

      const pixels = this.context.getImageData(
        0,
        0,
        this.canvasWidth,
        this.canvasHeight
      );

      this.context.clearRect(
        0,
        0,
        this.canvasWidth,
        this.canvasHeight
      );

      for (
        let y = 0;
        y < this.canvasHeight;
        y += this.gap
      ) {
        for (
          let x = 0;
          x < this.canvasWidth;
          x += this.gap
        ) {
          const index = (y * this.canvasWidth + x) * 4;
          const alpha = pixels.data[index + 3];

          if (alpha > 0) {
            const red = pixels.data[index];
            const green = pixels.data[index + 1];
            const blue = pixels.data[index + 2];

            const color = `rgb(${red}, ${green}, ${blue})`;

            this.particles.push(
              new Particle(this, x, y, color)
            );
          }
        }
      }
    }

    render() {
      this.scrollProgress += (this.targetScroll - this.scrollProgress) * 0.025;

      if (Math.abs(this.targetScroll - this.scrollProgress) < 0.001) {
        this.scrollProgress = this.targetScroll;
      }

      this.particles.forEach(particle => {
        particle.update();
        particle.draw();
      });
    }

    resize(width, height) {
      this.canvasWidth = width;
      this.canvasHeight = height;

      this.createText();
    }
  }

  let effect;

  function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    if (!effect) {
      effect = new Effect(
        ctx,
        canvas.width,
        canvas.height
      );
    } else {
      effect.resize(
        canvas.width,
        canvas.height
      );
    }
  }

  function animate() {
    ctx.clearRect(
      0,
      0,
      canvas.width,
      canvas.height
    );

    effect.render();

    requestAnimationFrame(animate);
  }

  // MOUSE MOVEMENT
  window.addEventListener('mousemove', (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
  });

  window.addEventListener('mouseout', (e) => {
    if (!e.relatedTarget) {
      mouse.x = -1000;
      mouse.y = -1000;
    }
  });

  // SCROLL / ZOOM
  window.addEventListener('wheel', (e) => {
    if (!effect) return;

    if (e.deltaY > 0) {
      // Вниз — разлёт
      effect.targetScroll = 0;
    } else if (e.deltaY < 0) {
      // Вверх — сборка
      effect.targetScroll = 1;
    }
  }, { passive: true });

  // TOUCH
  window.addEventListener('touchmove', (e) => {
    if (e.touches.length > 0) {
      mouse.x = e.touches[0].clientX;
      mouse.y = e.touches[0].clientY;
    }
  }, { passive: true });

  window.addEventListener('touchend', () => {
    mouse.x = -1000;
    mouse.y = -1000;
  });

  window.addEventListener('resize', resizeCanvas);

  resizeCanvas();
  animate();

});
