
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
    radius: 200
  };

  class Particle {
    constructor(effect, x, y, color) {
      this.effect = effect;

      this.originX = x;
      this.originY = y;

      this.scatterX = Math.random() * effect.canvasWidth;
      this.scatterY = Math.random() * effect.canvasHeight;

      this.x = this.scatterX;
      this.y = this.scatterY;

      this.color = color;
      this.size = 3;
    }

    update(formation) {
      const targetX =
        this.scatterX +
        (this.originX - this.scatterX) * formation;

      const targetY =
        this.scatterY +
        (this.originY - this.scatterY) * formation;

      this.x += (targetX - this.x) * 0.025;
      this.y += (targetY - this.y) * 0.025;
    }

    draw() {
      const ctx = this.effect.context;

      ctx.fillStyle = this.color;
      ctx.fillRect(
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

      this.formation = 0;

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

      for (let y = 0; y < this.canvasHeight; y += this.gap) {
        for (let x = 0; x < this.canvasWidth; x += this.gap) {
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
      const centerX = this.canvasWidth / 2;
      const centerY = this.canvasHeight / 2;

      const dx = mouse.x - centerX;
      const dy = mouse.y - centerY;

      const distance = Math.sqrt(dx * dx + dy * dy);
      const targetFormation = distance < mouse.radius ? 1 : 0;

      this.formation += (targetFormation - this.formation) * 0.025;

      this.particles.forEach(particle => {
        particle.update(this.formation);
        particle.draw();
      });
    }

    resize(width, height) {
      this.canvasWidth = width;
      this.canvasHeight = height;
      this.formation = 0;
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

  canvas.addEventListener('pointermove', (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
  });

  canvas.addEventListener('pointerleave', () => {
    mouse.x = -1000;
    mouse.y = -1000;
  });

  window.addEventListener('resize', resizeCanvas);

  resizeCanvas();
  animate();
});
