export default function describe(_ctx,args) {
  if (args.action !== 'describe') throw new Error('Unsupported request');
  return {name:'Signal',contracts:[
    'messaging.conversations.list','messaging.conversations.get',
    'messaging.messages.list','messaging.messages.get','messaging.messages.send','messaging.reactions.update',
  ]};
}
