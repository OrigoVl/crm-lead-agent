import { END, START, StateGraph } from '@langchain/langgraph';
import { createNodes, type AgentDeps } from './nodes';
import { AgentState, type AgentStateType } from './state';

const after = (next: string) => (s: AgentStateType) => (s.decision ? 'finalize' : next);

export function buildGraph(deps: AgentDeps) {
  const n = createNodes(deps);
  const g = new StateGraph(AgentState)
    .addNode('validateInput', n.validateInput)
    .addNode('sanitize', n.sanitize)
    .addNode('extract', n.extract)
    .addNode('triageMessage', n.triage)
    .addNode('planSteps', n.planSteps)
    .addNode('validatePlan', n.validatePlan)
    .addNode('execute', n.execute)
    .addNode('policyGate', n.policy)
    .addNode('draftReply', n.draftReply)
    .addNode('verifyDraft', n.verifyDraft)
    .addNode('humanApproval', n.humanApproval)
    .addNode('commit', n.commit)
    .addNode('finalize', n.finalize)
    .addEdge(START, 'validateInput')
    .addConditionalEdges('validateInput', after('sanitize'), ['sanitize', 'finalize'])
    .addEdge('sanitize', 'extract')
    .addConditionalEdges('extract', after('triageMessage'), ['triageMessage', 'finalize'])
    .addConditionalEdges('triageMessage', after('planSteps'), ['planSteps', 'finalize'])
    .addConditionalEdges('planSteps', after('validatePlan'), ['validatePlan', 'finalize'])
    .addConditionalEdges('validatePlan', (s) => (s.decision ? 'finalize' : s.planFeedback ? 'planSteps' : 'execute'), [
      'planSteps',
      'execute',
      'finalize',
    ])
    .addConditionalEdges('execute', after('policyGate'), ['policyGate', 'finalize'])
    .addConditionalEdges('policyGate', after('draftReply'), ['draftReply', 'finalize'])
    .addConditionalEdges('draftReply', after('verifyDraft'), ['verifyDraft', 'finalize'])
    .addConditionalEdges(
      'verifyDraft',
      (s) => (s.decision ? 'finalize' : s.draftFeedback ? 'draftReply' : 'humanApproval'),
      ['draftReply', 'humanApproval', 'finalize'],
    )
    .addConditionalEdges('humanApproval', after('commit'), ['commit', 'finalize'])
    .addEdge('commit', 'finalize')
    .addEdge('finalize', END);
  return g;
}
