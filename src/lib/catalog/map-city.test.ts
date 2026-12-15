import assert from "node:assert/strict";
import test from "node:test";

import { BELARUS_CITIES } from "./city-taxonomy";
import { explicitMapCities, explicitMapCity, MAP_ALL_CITIES, MAP_FRAME_CITY_CAP, mapFrameCities, rankRepresentedCities } from "./map-city";

const minsk = { south: 53.82, west: 27.4, north: 53.98, east: 27.72 };
const neighborhood = { south: 53.925, west: 27.59, north: 53.94, east: 27.62 };

test("the map filter keeps several cities and does not turn them into the whole country", () => {
  assert.deepEqual(explicitMapCities("minsk,gomel", "vitebsk"), { slugs: ["minsk", "gomel"], nationwide: false });
  assert.deepEqual(explicitMapCities(undefined, "minsk"), { slugs: ["minsk"], nationwide: false });
  assert.deepEqual(explicitMapCities(MAP_ALL_CITIES, "minsk"), { slugs: [], nationwide: true });
});

test("the busiest cities lead and the row stays ten long", () => {
  const names = rankRepresentedCities([
    { city: "Пинск", total: 3 },
    { city: "Минск", total: 20 },
    { city: "пинск", total: 2 },
  ]);
  assert.deepEqual(names.slice(0, 3), ["Минск", "Пинск", "Гомель"]);
  assert.equal(names.length, 10);
  assert.equal(new Set(names).size, 10);
});

test("the map filter keeps a detected city and a whole-country choice apart", () => {
  assert.deepEqual(explicitMapCity(undefined, "minsk"), { slug: "minsk", nationwide: false });
  assert.deepEqual(explicitMapCity("gomel", "minsk"), { slug: "gomel", nationwide: false });
  assert.deepEqual(explicitMapCity(MAP_ALL_CITIES, "minsk"), { slug: null, nationwide: true });
  assert.deepEqual(explicitMapCity(undefined, undefined), { slug: null, nationwide: false });
});

test("several chosen cities stay in the written order", () => {
  assert.deepEqual(mapFrameCities("минск, гомель", minsk), ["Минск", "Гомель"]);
});

test("a chosen catalog city stays the list city", () => {
  assert.deepEqual(mapFrameCities("минск", { south: 52, west: 23, north: 56, east: 33 }), ["Минск"]);
  assert.deepEqual(mapFrameCities("не город", minsk), []);
});

test("a city center inside the frame keeps that city", () => {
  assert.deepEqual(mapFrameCities("", minsk), ["Минск"]);
});

test("a wide frame keeps every city center it holds", () => {
  const cities = mapFrameCities("", { south: 51.2, west: 23.1, north: 56.2, east: 32.8 });
  assert.ok(cities.includes("Минск"));
  assert.ok(cities.includes("Гомель"));
  assert.ok(cities.length > 1);
});

test("a zoomed neighborhood uses the city of the trainers in the frame", () => {
  assert.deepEqual(mapFrameCities("", neighborhood), []);
  assert.deepEqual(mapFrameCities("", neighborhood, ["минск"]), ["Минск"]);
});

test("a chosen small city keeps trainers who have no street", () => {
  assert.deepEqual(mapFrameCities("Марьина Горка", minsk), ["Марьина Горка"]);
  assert.deepEqual(mapFrameCities("щучин", neighborhood), ["Щучин"]);
});

test("a precise pin in a small city keeps that city", () => {
  assert.deepEqual(mapFrameCities("", neighborhood, ["Щучин"]), ["Щучин"]);
});

test("one frame keeps at most 50 cities", () => {
  const cities = mapFrameCities("", neighborhood, [...BELARUS_CITIES]);
  assert.equal(cities.length, MAP_FRAME_CITY_CAP);
  assert.ok(cities.includes("Марьина Горка"));
});
