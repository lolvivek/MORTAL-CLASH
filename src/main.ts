import { UI } from './ui/UI';
import { Input } from './input/Input';
import { Game } from './core/Game';
import { injectSpeedInsights } from '@vercel/speed-insights';

// Inject Vercel Speed Insights
injectSpeedInsights();

const ui = new UI();
const input = new Input();
const game = new Game(ui, input);

game
  .init()
  .then(() => {
    ui.removeLoading();
    ui.showMenu();
  })
  .catch((err: unknown) => {
    console.error('MORTAL CLASH failed to start', err);
    const loading = document.getElementById('loading');
    if (loading) {
      loading.textContent = 'FAILED TO START — CHECK THE BROWSER CONSOLE';
      loading.style.letterSpacing = '0.08em';
      loading.style.fontSize = '12px';
    }
  });
