import { newRoom, type RoomDefinition } from '../domain/model.ts';

export type MapTemplate = {
  description: string;
  definition: RoomDefinition;
};

export const mapTemplates: readonly MapTemplate[] = [
  {
    description: 'An introductory route with two obstacles and a finish zone.',
    definition: {...newRoom('First circuit'), goal:{x:35,y:11,width:2,height:6}},
  },
  {
    description: 'Loop around a center block to practice corners and tight turns.',
    definition: {
      schemaVersion: 1,
      name: 'Turn box',
      arena: {width:32, height:24},
      spawn: {x:5, y:5, direction:'right'},
      obstacles: [{id:'center-block', x:9, y:9, width:14, height:6, boostable:false}],
      goal: null,
    },
  },
  {
    description: 'Follow a long boost wall, then feel your speed decay after it ends.',
    definition: {
      schemaVersion: 1,
      name: 'Boost straight',
      arena: {width:95, height:22},
      spawn: {x:8, y:10, direction:'right'},
      obstacles: [{id:'boost-wall', x:5, y:10.45, width:63, height:1, boostable:true}],
      goal: null,
    },
  },
  {
    description: 'Follow the food trail to test scoring, growth, and the boost from eating.',
    definition: {
      schemaVersion: 1,
      name: 'Food trail',
      arena: {width:48, height:24},
      spawn: {x:5, y:12, direction:'right'},
      obstacles: [],
      goal: null,
      food: Array.from({length:48},(_,i)=>({x:8+i*.45,y:12})),
    },
  },
  {
    description: 'Thread three narrow gates at alternating heights to reach the goal.',
    definition: {
      schemaVersion: 1,
      name: 'Clearance gates',
      arena: {width:48, height:24},
      spawn: {x:5, y:10, direction:'right'},
      obstacles: [
        {id:'gate-1-top', x:12, y:0, width:1, height:9.5, boostable:false},
        {id:'gate-1-bottom', x:12, y:10.5, width:1, height:13.5, boostable:false},
        {id:'gate-2-top', x:23, y:0, width:1, height:13.55, boostable:false},
        {id:'gate-2-bottom', x:23, y:14.45, width:1, height:9.55, boostable:false},
        {id:'gate-3-top', x:34, y:0, width:1, height:9.6, boostable:false},
        {id:'gate-3-bottom', x:34, y:10.4, width:1, height:13.6, boostable:false},
      ],
      goal: {x:42, y:9.4, width:2, height:1.2},
    },
  },
];

export const modePracticeMaps = [
  {
    id:'practice-tracer-switchbacks',
    definition:{
      schemaVersion:1,
      name:'Tracer switchbacks',
      mode:'tracer',
      arena:{width:25,height:17},
      spawn:{x:6,y:8,direction:'right'},
      obstacles:[],
      goal:null,
      trace:[
        {x:6,y:8}, {x:9.5,y:8}, {x:9.5,y:9.25}, {x:11,y:9.25},
        {x:11,y:7.25}, {x:12.5,y:7.25}, {x:12.5,y:10.25}, {x:17,y:10.25},
      ],
    },
  },
  {
    id:'practice-survival-bloom',
    definition:{
      schemaVersion:1,
      name:'Survival bloom',
      mode:'survival',
      arena:{width:30,height:20},
      spawn:{x:5,y:11,direction:'right'},
      obstacles:[],
      goal:null,
      hotspots:[
        {id:'north',x:13,y:7.5,radius:3.3,start:1,warning:4,active:2,repeat:10},
        {id:'east',x:17,y:9.5,radius:3.5,start:2.2,warning:3.8,active:2.25,repeat:10},
        {id:'south',x:15,y:14.2,radius:3.4,start:3.2,warning:4,active:2,repeat:10},
        {id:'far-east',x:22,y:12.5,radius:3.8,start:4.6,warning:3.5,active:2.5,repeat:10},
      ],
    },
  },
] satisfies [{id:string;definition:RoomDefinition},{id:string;definition:RoomDefinition}];
