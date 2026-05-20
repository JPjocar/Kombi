import type { Place } from './types';

/** Common Arequipa destinations curated for the MVP search experience. */
export const POPULAR_PLACES: Place[] = [
  {
    id: 'plaza-armas',
    name: 'Plaza de Armas',
    hint: 'Centro Histórico',
    location: { latitude: -16.39889, longitude: -71.535 },
  },
  {
    id: 'mall-aventura',
    name: 'Mall Aventura Plaza',
    hint: 'Av. Porongoche, Paucarpata',
    location: { latitude: -16.4239, longitude: -71.5048 },
  },
  {
    id: 'real-plaza',
    name: 'Real Plaza Arequipa',
    hint: 'Av. Ejército, Cayma',
    location: { latitude: -16.3893, longitude: -71.5614 },
  },
  {
    id: 'unsa',
    name: 'UNSA — Área de Ingenierías',
    hint: 'Av. Independencia',
    location: { latitude: -16.4053, longitude: -71.522 },
  },
  {
    id: 'terminal-terrestre',
    name: 'Terminal Terrestre',
    hint: 'Av. Andrés Avelino Cáceres',
    location: { latitude: -16.4276, longitude: -71.539 },
  },
  {
    id: 'aeropuerto',
    name: 'Aeropuerto Rodríguez Ballón',
    hint: 'Zamácola, Cerro Colorado',
    location: { latitude: -16.3411, longitude: -71.5806 },
  },
  {
    id: 'mirador-yanahuara',
    name: 'Mirador de Yanahuara',
    hint: 'Yanahuara',
    location: { latitude: -16.3933, longitude: -71.5469 },
  },
  {
    id: 'monasterio-santa-catalina',
    name: 'Monasterio de Santa Catalina',
    hint: 'Centro Histórico',
    location: { latitude: -16.395, longitude: -71.5365 },
  },
  {
    id: 'hospital-honorio',
    name: 'Hospital Honorio Delgado',
    hint: 'Av. Daniel A. Carrión',
    location: { latitude: -16.4067, longitude: -71.5278 },
  },
  {
    id: 'parque-lambramani',
    name: 'Parque Lambramani',
    hint: 'José Luis Bustamante y Rivero',
    location: { latitude: -16.4197, longitude: -71.5176 },
  },
];
