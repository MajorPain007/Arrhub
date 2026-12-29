import { mount } from 'svelte';
import '@fontsource/roboto/300.css';
import '@fontsource/roboto/400.css';
import '@fontsource/roboto/700.css';
import './app.css';
import './arr.css';
import App from './App.svelte';
import { applyGlass, glassOf, supportsRefraction } from './lib/glass.ts';
import { applyLook, lookOf } from './lib/look.ts';
import { showTheme, themeOf } from './lib/theme.ts';
import { startLang } from './lib/locale.ts';
import { watchErrors } from './lib/clientlog.ts';

const light = window.matchMedia('(prefers-color-scheme: light)');
applyLook(document.documentElement, lookOf(localStorage));
showTheme(themeOf(localStorage));
light.addEventListener('change', () => showTheme(themeOf(localStorage)));
applyGlass(document.documentElement, glassOf(localStorage), supportsRefraction(navigator));
startLang();
watchErrors();

mount(App, { target: document.getElementById('app')! });
