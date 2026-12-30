import { Engine } from './core/Engine';

const container = document.getElementById('app')!;
const engine = new Engine(container);
engine.start();

// Expose for debugging
(window as any).engine = engine;
