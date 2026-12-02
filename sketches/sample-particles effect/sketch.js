
window.addEventListener('load', () => {

  const canvas = document.createElement('canvas');
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d', {
    willReadFrequently: true
  });

  document.body.style.margin = '0';
  document.body.style.overflow = 'hidden';
  document.body.style.background = '#000000';

  canvas.style.display = 'block';

  const mouse = {
    x: -1000,
    y: -1000,
    radius: 120
  };

  class Particle {
    constructor(effect, x, y, color) {
      this.effect = effect;

      this.x = Math.random() * effect.canvasWidth;
      this.y = Math.random() * effect.canvasHeight;

      this.originX = x;
      this.originY = y;

      this.color = color;
      this.size = 3;

      this.vx = 0;
      this.vy = 0;

      this.friction = Math.random() * 0.15 + 0.82;
      this.ease = Math.random() * 0.04 + 0.015;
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

    update() {
      const dx = mouse.x - this.x;
      const dy = mouse.y - this.y;

      const distance = dx * dx + dy * dy;

      if (distance < mouse.radius * mouse.radius && distance > 0) {
        const force = (mouse.radius - Math.sqrt(distance)) / mouse.radius;
        const angle = Math.atan2(dy, dx);

        this.vx -= Math.cos(angle) * force * 5;
        this.vy -= Math.sin(angle) * force * 5;
      }

      this.vx += (this.originX - this.x) * this.ease;
      this.vy += (this.originY - this.y) * this.ease;

      this.vx *= this.friction;
      this.vy *= this.friction;

      this.x += this.vx;
      this.y += this.vy;
    }
  }

  class Effect {
    constructor(context, width, height) {
      this.context = context;

      this.canvasWidth = width;
      this.canvasHeight = height;

      this.particles = [];
      this.gap = 3;

      this.createText();
    }

    createText() {
      const ctx = this.context;

      ctx.clearRect(
        0, 0,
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
        0, 0,
        this.canvasWidth,
        this.canvasHeight
      );

      gradient.addColorStop(0.2, 'red');
      gradient.addColorStop(0.5, 'magenta');
      gradient.addColorStop(0.8, 'yellow');

      ctx.fillStyle = gradient;

      ctx.fillText(
        '3',
        this.canvasWidth / 2,
        this.canvasHeight / 2
      );

      this.convertToParticles();
    }

    convertToParticles() {
      this.particles = [];

      const pixels = this.context.getImageData(
        0, 0,
        this.canvasWidth,
        this.canvasHeight
      );

      this.context.clearRect(
        0, 0,
        this.canvasWidth,
        this.canvasHeight
      );

      for (let y = 0; y < this.canvasHeight; y += this.gap) {
        for (let x = 0; x < this.canvasWidth; x += this.gap) {

          const index =
            (y * this.canvasWidth + x) * 4;

          const alpha = pixels.data[index + 3];

          if (alpha > 0) {
            const red = pixels.data[index];
            const green = pixels.data[index + 1];
            const blue = pixels.data[index + 2];

            const color =
              `rgb(${red}, ${green}, ${blue})`;

            this.particles.push(
              new Particle(this, x, y, color)
            );
          }
        }
      }
    }

    render() {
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

  let effect;

  function animate() {
    ctx.clearRect(
      0, 0,
      canvas.width,
      canvas.height
    );

    effect.render();

    requestAnimationFrame(animate);
  }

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

  window.addEventListener('touchmove', (e) => {
    mouse.x = e.touches[0].clientX;
    mouse.y = e.touches[0].clientY;
  }, { passive: true });

  window.addEventListener('touchend', () => {
    mouse.x = -1000;
    mouse.y = -1000;
  });

  window.addEventListener('resize', resizeCanvas);

  resizeCanvas();
  animate();

});
