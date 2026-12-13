import type { Config } from 'tailwindcss';
const config: Config = { content: ['./app/**/*.{js,ts,jsx,tsx,mdx}', './components/**/*.{js,ts,jsx,tsx,mdx}'], theme: { extend: { colors: { ink: '#202321', muted: '#777D77', paper: '#F7F7F3', line: '#E8E9E3', accent: '#426B59' }, boxShadow: { soft: '0 8px 30px rgba(32,35,33,.05)' } } }, plugins: [] };
export default config;
