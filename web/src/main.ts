import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { applyGlass, glassOf, supportsRefraction } from './lib/glass.ts';

applyGlass(document.documentElement, glassOf(localStorage), supportsRefraction(navigator));

mount(App, { target: document.getElementById('app')! });
