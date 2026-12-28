import assert from 'node:assert/strict'
import { test } from 'node:test'
import { numeros, recortar } from '../src/recorte.js'

test('páginas: recorta a lista e corrige página fora do intervalo', () => {
  assert.deepEqual(recortar(229, 50, 5), { atual: 5, total: 5, inicio: 200, fim: 229 })
  assert.deepEqual(recortar(12, 10, 9), { atual: 2, total: 2, inicio: 10, fim: 12 })
  assert.deepEqual(recortar(10, 10, 1), { atual: 1, total: 1, inicio: 0, fim: 10 })
  assert.deepEqual(recortar(0, 10, 3), { atual: 1, total: 1, inicio: 0, fim: 0 })
})

test('páginas: mostra a primeira, a última e as vizinhas', () => {
  assert.deepEqual(numeros(1, 1), [1])
  assert.deepEqual(numeros(1, 23), [1, 2, 0, 23])
  assert.deepEqual(numeros(12, 23), [1, 0, 11, 12, 13, 0, 23])
  assert.deepEqual(numeros(4, 5), [1, 2, 3, 4, 5])
})
