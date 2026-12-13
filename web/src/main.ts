import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { applyGlass, glassOf, supportsRefraction } from './lib/glass.ts';
import { showTheme, themeOf } from './lib/theme.ts';
import { startLang } from './lib/locale.ts';

const light = window.matchMedia('(prefers-color-scheme: light)');
showTheme(themeOf(localStorage));
light.addEventListener('change', () => showTheme(themeOf(localStorage)));
applyGlass(document.documentElement, glassOf(localStorage), supportsRefraction(navigator));
startLang();

mount(App, { target: document.getElementById('app')! });
