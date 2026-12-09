import { CommitteeABI, CommunityABI } from '../config/abis.js';
import { multicallRead } from './multicall.js';

const socialCurationFactoryAbi = ['function createdPoolOfCommunity(address) view returns (bool)'];

export async function readSocialPoolCreation({ readProvider, contracts, communityAddress }) {
  const factoryAddress = contracts.SocialCurationFactory;
  const blockTag = await readProvider.getBlockNumber();
  const { created, approved, fee, calculator } = await multicallRead(readProvider, contracts.Multicall3, [
    {
      key: 'created', target: factoryAddress, contractInterface: socialCurationFactoryAbi,
      functionName: 'createdPoolOfCommunity', args: [communityAddress],
    },
    {
      key: 'approved', target: contracts.Committee, contractInterface: CommitteeABI,
      functionName: 'verifyContract', args: [factoryAddress],
    },
    {
      key: 'fee', target: contracts.Committee, contractInterface: CommitteeABI,
      functionName: 'getCommunitySettingsFee',
    },
    {
      key: 'calculator', target: communityAddress, contractInterface: CommunityABI,
      functionName: 'rewardCalculator',
    },
  ], { blockTag });
  const usesHourlyCalculator = calculator.toLowerCase() === contracts.HourlyTickCalculator?.toLowerCase();
  return { created, approved, fee, usesHourlyCalculator, factoryAddress, meta: '0x' };
}
