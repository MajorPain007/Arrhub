import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { applyGlass, glassOf, supportsRefraction } from './lib/glass.ts';
import { applyTheme, themeOf } from './lib/theme.ts';

const light = window.matchMedia('(prefers-color-scheme: light)');
applyTheme(document.documentElement, themeOf(localStorage), light.matches);
light.addEventListener('change', () => applyTheme(document.documentElement, themeOf(localStorage), light.matches));
applyGlass(document.documentElement, glassOf(localStorage), supportsRefraction(navigator));

mount(App, { target: document.getElementById('app')! });
