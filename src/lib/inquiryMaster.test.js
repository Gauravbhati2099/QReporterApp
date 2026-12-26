import assert from 'node:assert/strict'
import test from 'node:test'
import { getInquiryMasterLabel } from './inquiryMaster.js'

test('master labels add descriptions and retain their codes when descriptions are absent', () => {
  assert.equal(getInquiryMasterLabel('customerGroup', '', 'CB'), 'Cable (CB)')
  assert.equal(getInquiryMasterLabel('usageType', 'BUD'), 'Budgetary (BUD)')
})

test('master labels preserve unmapped descriptions and unspecified values', () => {
  assert.equal(getInquiryMasterLabel('productGroup', 'Tools'), 'Tools')
  assert.equal(getInquiryMasterLabel('productGroup', ''), 'Unspecified')
})
