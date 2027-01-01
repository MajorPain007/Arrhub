import { mount } from 'svelte';
import '@fontsource/roboto/400.css';
import '@fontsource/roboto/700.css';
import './app.css';
import App from './App.svelte';
import { startLang } from './lib/locale.ts';
import { showTheme, themeOf } from './lib/theme.ts';

showTheme(themeOf(localStorage));
window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => showTheme(themeOf(localStorage)));
startLang();

mount(App, { target: document.getElementById('app')! });
