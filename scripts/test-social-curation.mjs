import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ethers } from 'ethers';
import { CommitteeABI, CommunityABI, Multicall3ABI } from '../src/config/abis.js';
import { readSocialPoolCreation } from '../src/utils/socialCuration.js';

const contracts = {
  Multicall3: '0xcA11bde05977b3631167028862bE2a173976CA11',
  Committee: '0x0000000000000000000000000000000000000001',
  SocialCurationFactory: '0x0000000000000000000000000000000000000002',
  HourlyTickCalculator: '0x0000000000000000000000000000000000000004',
};
const communityAddress = '0x0000000000000000000000000000000000000003';
const factory = new ethers.Interface(['function createdPoolOfCommunity(address) view returns (bool)']);
const committee = new ethers.Interface(CommitteeABI);
const community = new ethers.Interface(CommunityABI);
const multicall = new ethers.Interface(Multicall3ABI);
const fee = ethers.parseEther('0.01');

function mockProvider({ created, fail = false, calculator = contracts.HourlyTickCalculator }) {
  let batches = 0;
  return {
    get batches() { return batches; },
    getBlockNumber: async () => 123,
    call: async ({ to, data, blockTag }) => {
      batches++;
      assert.equal(to, contracts.Multicall3);
      assert.equal(blockTag, 123);
      const [calls] = multicall.decodeFunctionData('aggregate3', data);
      assert.deepEqual(calls.map(([target, allowFailure, callData]) => ({ target, allowFailure, callData })), [
        { target: contracts.SocialCurationFactory, allowFailure: false, callData: factory.encodeFunctionData('createdPoolOfCommunity', [communityAddress]) },
        { target: contracts.Committee, allowFailure: false, callData: committee.encodeFunctionData('verifyContract', [contracts.SocialCurationFactory]) },
        { target: contracts.Committee, allowFailure: false, callData: committee.encodeFunctionData('getCommunitySettingsFee') },
        { target: communityAddress, allowFailure: false, callData: community.encodeFunctionData('rewardCalculator') },
      ]);
      return multicall.encodeFunctionResult('aggregate3', [[
        { success: !fail, returnData: fail ? '0x' : factory.encodeFunctionResult('createdPoolOfCommunity', [created]) },
        { success: true, returnData: committee.encodeFunctionResult('verifyContract', [true]) },
        { success: true, returnData: committee.encodeFunctionResult('getCommunitySettingsFee', [fee]) },
        { success: true, returnData: community.encodeFunctionResult('rewardCalculator', [calculator]) },
      ]]);
    },
  };
}

test('reads eligibility and fee in one fixed-block Multicall, independently of the active-pool list', async () => {
  for (const created of [false, true]) {
    const readProvider = mockProvider({ created });
    const result = await readSocialPoolCreation({ readProvider, contracts, communityAddress });
    assert.deepEqual(result, { created, approved: true, fee, usesHourlyCalculator: true, factoryAddress: contracts.SocialCurationFactory, meta: '0x' });
    assert.equal(readProvider.batches, 1);
  }
});

test('identifies a community configured with a different calculator', async () => {
  const readProvider = mockProvider({ created: false, calculator: ethers.ZeroAddress });
  const result = await readSocialPoolCreation({ readProvider, contracts, communityAddress });
  assert.equal(result.usesHourlyCalculator, false);
  assert.equal(readProvider.batches, 1);
});

test('rejects an unsuccessful required read', async () => {
  const readProvider = mockProvider({ fail: true });
  await assert.rejects(readSocialPoolCreation({ readProvider, contracts, communityAddress }), /Required Multicall failed: created/);
  assert.equal(readProvider.batches, 1);
});
