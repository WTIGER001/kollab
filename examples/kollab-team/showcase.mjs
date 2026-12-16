import { readFileSync } from 'node:fs';
// Keep one stable key per editor node or macroBlock type. The directory and
// sibling links are derived from the same entries as the individual pages.
const text = value => ({type:'text', text:value});
const paragraph = (...items) => ({type:'paragraph', content:items.map(item => typeof item === 'string' ? text(item) : item)});
const heading = title => ({type:'heading', attrs:{level:3}, content:[text(title)]});
const block = (type, config={}) => ({type:'macroBlock', attrs:{type, config}});
const link = (key, label) => `[${label}](page:macro-${key})`;
const fence = node => typeof node === 'string' ? node : '```kollab\n'+JSON.stringify(node)+'\n```';
const copy = 'Select **Edit** and copy this block onto a practice page. This block has no slash command.';
const menu = (query, name) => `Select **Edit**, type \`/${query}\` on a new line and choose **${name}**.`;
const summary = [
  ['Track','Session','Minutes'], ['Writing','Outlines','10'], ['Writing','Examples','15'],
  ['Review','Feedback','20'], ['Review','Revision','10'],
];
const table = {
  type:'table', attrs:{tableId:'workshop'}, content:summary.map((row,i)=>({
    type:'tableRow', content:row.map((cell,j)=>({
      type:i ? 'tableCell' : 'tableHeader', attrs:{columnId:['track','session','minutes'][j]},
      content:[paragraph(cell)],
    })),
  })),
};

// The editor uses the same local questions for an unsaved workshop collection.
// The transfer carries a sample flag, never grants, credentials or participant data.
export const collections=JSON.parse(readFileSync(new URL('../../frontend/src/components/workspace/workshop.json',import.meta.url),'utf8'));

export function showcase(id) {
  const groups = new Map();
  const entries = new Map();
  let group;
  function section(title) { group = []; groups.set(title,group); }
  function example(key,title,description,insert,demo,exercise,related) {
    if(entries.has(key)) throw Error('Duplicate example '+key);
    entries.set(key,{title,description,insert,demo,exercise,related});
    group.push(key);
  }
  function macro(key,title,description,query,config,exercise,related) {
    example(key,title,description,query ? menu(query,title) : copy,block(key,config),exercise,related);
  }

  section('Write and highlight');
  example('calloutPanel','Callout Panel','Draw attention to a tip, a decision or a problem.',
    menu('info','Info Panel')+' Use the panel toolbar to change its style.',
    [
      ['info','Workshop location','Meet in the Library on the ground floor.'],
      ['note','Room change','The Studio is reserved for recording.'],
      ['tip','Bring a draft','A paragraph is enough for the editing exercise.'],
      ['warning','Shared pages','Changes to this example are visible to other readers.'],
      ['error','Upload failed','The handout is missing. Ask the host for a fresh copy.'],
      ['check','Ready to start','Everyone has a practice page.'],
    ].map(([type,title,body])=>({type:'calloutPanel',attrs:{type,title},content:[paragraph(body)]})),
    'Change the room notice from Note to Info. Press **Enter** in its title to move into the body.',['details','inlineStatus']);
  example('inlineStatus','Status Badge','Put a short label inside a sentence.',menu('status','Status Badge'),
    paragraph('Handout ',{type:'inlineStatus',attrs:{text:'READY',color:'green'}},' · Slides ',{type:'inlineStatus',attrs:{text:'IN REVIEW',color:'yellow'}}),
    'Select the second badge, enter READY and choose green. The page review state stays the same.',['status-badge','content-review']);
  macro('status-badge','Status Indicator','Show the state of a task as a standalone block.','status',{status:'In Progress'},
    'Click the indicator in Edit mode to cycle through the states. Stop at Done.',['inlineStatus','progress']);
  example('inlineDate','Date Pill','Give a deadline a date picker right in the text.',menu('date','Date Pill'),
    paragraph('Send the reading list by ',{type:'inlineDate',attrs:{date:'2027-01-12',autoOpen:false}},'.'),
    'Select the date and move it one week later. Check the sentence in read mode.',['taskList','countdown']);
  example('taskList','Task List','Keep a checklist beside the work it describes.',menu('task','Task List'),
    '- [x] Book the Library.\n- [ ] Print six handouts.\n- [ ] Test the projector.',
    'Tick the handout task. Press **Enter** at the end of the last task to add a fourth item.',['inlineDate','progress']);
  example('details','Expandable Box','Keep optional instructions out of the main reading path.',menu('expand','Expandable Box'),
    {type:'details',attrs:{open:false},content:[
      {type:'detailsSummary',content:[text('What if I arrive after the exercise starts?')]},
      {type:'detailsContent',content:[paragraph('Pick up a handout by the door. Join a pair and take the reviewer role.')]},
    ]},'Open the question in read mode. In Edit mode, change the answer and collapse it again.',['tabsContainer','calloutPanel']);
  example('noFormatPanel','No Format Panel','Preserve punctuation and spacing exactly as typed.',menu('format','No Format Panel'),
    {type:'noFormatPanel',content:[text('**Draft**   |   [reviewer]   |   /status\n**Final**   |   [author]     |   /date')]},
    'Add a line starting with two asterisks. They should stay visible.',['markdown-paste','codeBlock']);
  example('codeBlock','Code Block','Show a small piece of source code with its indentation intact.',menu('code','Code Block'),
    '```json\n{\n  "room": "Library",\n  "seats": 12\n}\n```',
    'Change the number of seats to 16 and keep the JSON indentation.',['noFormatPanel','markdown-paste']);
  macro('markdown-paste','Markdown Import','Keep a Markdown draft beside its rendered result.','markdown',
    {isBlockMode:true,markdown:'### Review checklist\n\n- Verify **names** and dates.\n- Check every link.\n- Ask a reader to try the steps.'},
    'Edit the source and add a fourth bullet. Keep it in block mode so you can revisit the Markdown.',['noFormatPanel','taskList']);

  section('Arrange a page');
  macro('hero','Hero / Banner','Welcome readers and send them to a starting page.','hero',
    {title:'Workshop studio',subtitle:'Choose a block to try on your practice page.',layoutVariant:'banner',alignment:'Center-Left',
     titleColor:'var(--primary-contrast)',subtitleColor:'var(--primary-contrast)',primaryCtaLabel:'Browse examples',primaryCtaUrl:'page:macro-showcase'},
    'Follow **Browse examples**. Return and use the settings to center the heading.',['cardsGrid','aura-action']);
  example('cardsGrid','Cards Grid','Make a set of choices easy to scan.',menu('cards','Cards Grid'),
    {type:'cardsGrid',attrs:{cardSize:'md',showBorder:true},content:[
      ['Prepare','Bring a one-page draft.'],['Pair up','Swap drafts with a partner.'],['Reflect','Share one change you kept.'],
    ].map(([title,body],i)=>({type:'cardItem',attrs:{cardId:'step-'+i},content:[heading(title),paragraph(body)]}))},
    'Shorten the second card and view the page in a narrow window. Watch how the cards wrap. Choose another theme in Settings → General, then return to compare the headings and borders in Light and Dark.',['layoutSection','tabsContainer']);
  example('tabsContainer','Tabs','Give each audience its own instructions in the same space.',menu('tabs','Tabs'),
    {type:'tabsContainer',attrs:{activeTab:0,showBorder:true},content:[
      ['Author','Underline the sentence you want feedback on.'],['Reviewer','Read it aloud and say where you paused.'],['Host','Give each pair five minutes, then swap roles.'],
    ].map(([label,body],i)=>({type:'tabItem',attrs:{label,tabId:'role-'+i},content:[paragraph(body),...(i===1?[{
        type:'tabsContainer',attrs:{showBorder:true},content:['First pass','Second pass'].map((label,index)=>({
          type:'tabItem',attrs:{tabId:'review-'+index,label},content:[paragraph(index?'Read the revised sentence again. Did the pause disappear?':'Mark the spot where you paused.')]
        }))
      }]:[])]}))},
    'Choose **Reviewer**, then **Second pass**. Use **Copy link to tab** beside the inner tabs. Open that link in a new browser tab. Both Reviewer and Second pass should be selected.',['details','cardsGrid']);
  example('layoutSection','Columns','Compare two drafts or divide a checklist into stages.',
    menu('columns','2 Columns (50/50)')+' The same menu offers three columns and two unequal splits.',
    [['twocol','Before','After'],['threecol','Draft','Review','Publish'],['asymmetric-left','Main exercise','Time'],['asymmetric-right','Owner','Next step']].map(([layout,...titles],i)=>({
      type:'layoutSection',attrs:{layout},content:titles.map((title,j)=>({type:'layoutColumn',content:[heading(title),paragraph([
        ['Feedback should be provided.','Leave one comment by Friday.'],['Choose a topic.','Ask a peer.','Share the link.'],
        ['Rewrite a passive sentence with a clear owner.','5 min'],['Host','Read both versions aloud and compare them.'],
      ][i][j])]})),
    })),'Move between columns with **Tab**. Try the same text in a narrow and a wide column.',['cardsGrid','table']);
  macro('aura-action','Button link','Give readers one clear next action.','button',
    {title:'Learn Markdown syntax',url:'https://commonmark.org/help/'},
    'Change the label to Open the Markdown guide. Check the HTTPS destination before following the link.',['hero','markdown-paste']);
  example('customImage','Insert Image','Bring a shared image into a page and position it beside the text.',menu('image','Insert Image')+' Choose a file from the team library.',
    {type:'customImage',attrs:{src:'image-url:cover',imageId:'image:cover',alt:'Kollab workshop course cover',size:'O',alignment:'center',originalWidth:1280,originalHeight:720}},
    'Select the cover in Edit mode. Change its alignment and compare two sizes.',['single-attachment','hero']);

  section('Find and reuse information');
  example('tableOfContents','Table of Contents','Jump to headings on a long page.',menu('contents','Table of Contents'),
    [{type:'tableOfContents'},'### Before the workshop\n\nPrint the drafts.\n\n### During the workshop\n\nRead each draft aloud.\n\n### After the workshop\n\nCollect the revised versions.'],
    'Insert a heading called Resources. Look for it in the list and follow the link in read mode.',['children-display','page-index']);
  macro('children-display','Children Display','List the pages directly under a parent.','children',
    {depth:'1',sortBy:'title',sortOrder:'asc',displayType:'titles',layoutStyle:'bullets'},
    'This page has no children yet. Open **Browse every example by title** at the bottom of the [Macro Showcase](page:macro-showcase) for a populated list. On a practice page, add two child pages and reverse the sort order.',['page-index','tableOfContents']);
  macro('page-index','Page Index','Browse the pages you can access in this project.','index',
    {sortBy:'name',groupBy:'none',filterTags:[]},
    'Find Excerpt Area in read mode. In settings, switch from name to last updated and return to read mode.',['children-display','popular-labels']);
  macro('popular-labels','Tag summary','See how many pages use each tag.','tag',{title:'Tags in this project'},
    'Find the macro-showcase tag. Add it to a practice page and refresh this list to see the count change.',['page-index','page-properties-report']);
  example('excerpt','Excerpt Area','Maintain a passage once and reuse it on other pages.',menu('excerpt','Excerpt Area'),
    [{type:'excerpt',attrs:{name:'Arrival instructions',excerptId:'arrival'},content:[paragraph('Meet at the Library desk ten minutes before the workshop. Bring a draft and a pencil.')]},
    {type:'excerpt',attrs:{name:'Departure instructions',excerptId:'departure'},content:[paragraph('Return the pencils to the Library desk before leaving.')]}],
    'Find the same passage on '+link('excerpt-include','Excerpt Include')+'. Copy the entire Arrival instructions block on this page and paste it below. The copy should be named Arrival instructions (2). Rename the copy. The include should still show the original.',['excerpt-include','content-review']);
  macro('excerpt-include','Excerpt Include','Display the current passage from a source page you can read.','excerpt',
    {pageId:'id:macro-excerpt',excerptId:'arrival'},
    'Open settings and check the source against '+link('excerpt','Excerpt Area')+'. Switch between Arrival instructions and Departure instructions. Readers need access to both pages. On a practice copy with an approved source, choose **Show only while version … is approved**. Approve a change and refresh. The include should ask for review.',['excerpt','page-properties-report']);
  macro('page-properties','Page Properties','Give a page structured fields that a report can find.','properties',
    {properties:[{key:'Workshop room',value:'Library',type:'text'},{key:'Capacity',value:'12 seats',type:'text'},{key:'Next session',value:'2027-01-14',type:'date'}]},
    'Change Workshop room to Studio and save. Open '+link('page-properties-report','Properties Report')+' to check the new value.',['page-properties-report','table']);
  macro('page-properties-report','Properties Report','Collect matching fields from pages across the project.','properties',{key:'Workshop room'},
    'Follow the result to Page Properties. Try Area in the report filter to see a wider set of handbook pages.',['page-properties','page-index']);
  macro('attachments-list','Attachments List','Show all the files attached to this page.','attachments',{layout:'table'},
    'Find the instructor guide and course cover. Switch the layout from table to grid and compare the file names.',['single-attachment','customImage']);
  macro('single-attachment','File Preview','Let readers inspect one file without opening the attachment list.','preview',
    {attachmentId:'asset:preview-cover',layoutStyle:'preview',previewSize:'md'},
    'Switch the course cover from preview to tile in settings. Compare the space each view uses.',['attachments-list','customImage']);

  section('Plan and report');
  example('table','Table','Organize information in rows that readers can compare.',menu('table','Table'),table,
    'Add a row for a five-minute break. Compare this simple schedule with the grouped totals in Live Table Report.',['table-report','workbook']);
  const rooms=structuredClone(table);
  rooms.attrs.tableId='rooms';
  rooms.content=[['Room','Track'],['Library','Writing'],['Studio','Review']].map((cells,row)=>({
    type:'tableRow',content:cells.map((v,i)=>({type:row?'tableCell':'tableHeader',attrs:{columnId:['room','room-track'][i]},content:[paragraph(v)]}))
  }));
  example('table-report','Live Table Report','Filter a source table and chart a subtotal for each track.',
    menu('live','Live Table Report')+' Select a table on the same page. Select the room table second. Choose Track for both join keys, group by Track and sum Minutes.',
    [table,rooms,block('table-report',{tableId:'workshop',secondary:'rooms',mode:'join',leftKey:'track',rightKey:'room-track',group:'track',measure:'minutes',agg:'sum',chart:'bar'})],
    'Writing takes 25 minutes and Review takes 30. Filter Joined · Room with **equals** and choose Library. Only Writing should remain. Switch back to Any value. In Edit, try **max** for Minutes to see 15 and 20.',['table','chart-analytics']);
  macro('workbook','Spreadsheet','Use cell formulas to calculate how many handouts to print.','spreadsheet',
    {sheets:[{name:'Printing',rows:[['Group','People','Copies each','Print'],['Authors','6','2','=B2*C2'],['Reviewers','4','1','=B3*C3'],['Total','','','=SUM(D2:D3)'],['Groups','','','=COUNTA(A2:A3)'],['Copies per person','','','=ROUND($D$4/SUM(B2:B3),2)'],['Difference from 20','','','=ABS(20-$D$4)']]}]},
    'Select D4 to see its formula. Change B2 from 6 to 8. The total should increase from 16 to 20. D5 still counts two groups. D6 changes from 1.6 to 1.67 copies per person. D7 reaches zero.',['table','table-report']);
  const data = [{name:'Outline',value:10},{name:'Draft',value:25},{name:'Review',value:15},{name:'Revise',value:10}];
  example('chart-analytics','Chart','Compare the same hour of workshop time as minutes and as shares.',menu('chart','Chart'),
    ['bar','pie'].map(chartType=>block('chart-analytics',{title:chartType==='bar'?'Minutes by activity':'Share of the hour',chartType,data:JSON.stringify(data,null,2)})),
    'Change Draft to 20 and Revise to 15 in the bar chart settings. The pie chart keeps its own values.',['table-report','workbook']);
  macro('roadmap-planner','Roadmap Planner','Show how a writing project unfolds over several months.','roadmap',
    {title:'Publish the field guide',epics:JSON.stringify([
      {id:'research',title:'Interviews',start:0,duration:2,color:'var(--primary-color)'},
      {id:'writing',title:'Draft chapters',start:1,duration:3,color:'var(--secondary-color)'},
      {id:'review',title:'Peer review',start:3,duration:2,color:'var(--accent-color)'},
    ],null,2)},'In settings, change the duration of Peer review from 2 to 3. Look for the extra month on the timeline.',['team-calendars','progress']);
  macro('team-calendars','Team Calendar','Display a set of saved events on a calendar.','calendar',
    {title:'January 2027 writing sprint',events:JSON.stringify([
      {title:'Outline clinic',start:'2027-01-12T10:00:00',end:'2027-01-12T11:00:00'},
      {title:'Draft exchange',start:'2027-01-14T13:00:00',end:'2027-01-14T14:00:00'},
      {title:'Revision lab',start:'2027-01-15T09:00:00',end:'2027-01-15T10:00:00'},
    ],null,2)},'Go to January 2027 and switch to the week of January 12. Edit an event time in settings. These sample events send no invitations.',['roadmap-planner','inlineDate']);
  macro('progress','Progress','Show how much of a milestone is complete.','progress',{title:'Three of four drafts reviewed',percent:75},
    'Set Percent to 100 and change the label to All four drafts reviewed. The percentage is entered manually.',['taskList','status-badge']);
  macro('countdown','Countdown','Show how long remains before an event.','countdown',{title:'Sample archive opening · 1 January 2030',date:'2030-01-01T12:00:00Z'},
    'Choose a time a few minutes ahead in UTC. Watch the seconds change, then try a past date to see Ended.',['inlineDate','team-calendars']);

  section('Collect feedback and review work');
  function collection(kind,title,query,description,exercise,related) {
    const schema=collections[kind];
    const setup = {type:'details',attrs:{open:false},content:[
      {type:'detailsSummary',content:[text('Sample settings for a new collection')]},
      {type:'detailsContent',content:[
        paragraph('Title · '+schema.title),
        ...(kind==='poll'?[paragraph('One vote per person. Show totals to readers after closing.')]:[]),
        ...(kind==='form'?[paragraph('Allow multiple responses. Add a Manual run rule for Room equal to Studio. Set the status to review.')]:[]),
        ...schema.fields.map(field=>{
          const options=field.choices?.join(' · ') ?? (field.kind==='rating'?'Rating from 1 to 5':field.kind==='date'?'Date picker':field.kind==='related'?'Optional link to your own earlier request':'Short answer');
          return paragraph(field.label+' — '+options+(field.when?' (only after Yes)':''));
        }),
      ]},
    ]};
    const insert=menu(query,title)+' Save the page, then open **Edit settings**. This example starts with the sample settings below. Review them and choose **Save collection settings** once.';
    example(kind,title,description,[insert,setup],
      ['Use fictional answers only. Submissions are saved separately and page editors can read them.',block(kind,{blockId:id('collection:'+kind),workshopExample:true})],
      exercise,related);
  }
  collection('poll','Poll','poll','Let readers vote for one workshop topic.',
    'Vote for Tables. A reader sees the totals only after an editor closes the poll. Managers always see totals. After a vote, edit the poll title and save. Open **Question versions and response counts** to find the original vote.',['survey','form']);
  collection('survey','Survey','survey','Ask a follow-up question only when a reader wants another session.',
    'Set the last question to appear when the previous answer equals Yes. Switch between Yes and No to see the question appear and disappear.',['poll','form']);
  collection('form','Form and approvals','form','Link room requests, check the calendar and rehearse a manual approval rule.',
    'Submit a Studio request, then a Library request for the same date. Set Earlier request on the second one to the Studio entry. In **View**, choose **Calendar by Workshop date**. Expect two entries. As an editor, use **Preview manual rules**. Only the Studio request should move to review. Check its revision, apply, then return to Table and actions to try **Undo status**.',['survey','content-review']);
  macro('content-review','Content Review','Track a page review and the date it should be revisited.','review',{},
    'On a practice page, set the status to In review and choose a date. Approving a page records the snapshot used for sharing.',['inlineStatus','page-properties']);
  example('mention','Mention','Point readers to a teammate in the middle of a sentence.',
    'In **Edit**, type `@` followed by part of a teammate’s username. Choose the person from the list.',
    paragraph('Workshop host ',{type:'mention',attrs:{id:'kollab-demo-admin',username:'kollab-demo'}},' will bring the handouts.'),
    'Hover over the sample name. On a practice page, mention yourself, save and check your Mentions List.',['mentions-list','taskList']);
  macro('mentions-list','Mentions List','Find pages that mention a person.','mentions',{username:'kollab-demo',sortBy:'title'},
    'Look for Collaboration laboratory in read mode. In settings, choose yourself to see your own mentions. Your list may be empty.',['mention','page-index']);

  section('Draw and explain');
  example('mermaid','Mermaid Diagram','Turn a written sequence of steps into a diagram.',menu('mermaid','Mermaid Diagram'),
    '```mermaid\nflowchart LR\n  A[Draft] --> B{Ready?}\n  B -->|Yes| C[Publish]\n  B -->|No| D[Revise]\n  D --> A\n```',
    'Replace Publish with Share in the diagram source. Confirm that the Yes branch ends at Share.',['drawio','excalidraw']);
  const stages=['Draft','Review','Publish'];
  const xml='<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>'+
    stages.map((name,i)=>`<mxCell id="g${i+2}" parent="1" value="${name}" vertex="1"><mxGeometry x="${i*180+20}" y="20" width="120" height="60" as="geometry"/></mxCell>`).join('')+
    [2,3].map(i=>`<mxCell id="e${i}" parent="1" edge="1" source="g${i}" target="g${i+1}"><mxGeometry relative="1" as="geometry"/></mxCell>`).join('')+'</root></mxGraphModel>';
  const svg = body => '<svg xmlns="http://www.w3.org/2000/svg" width="520" height="100" viewBox="0 0 520 100" font-family="sans-serif" font-size="16">'+body+'</svg>';
  const flow=svg(stages.map((name,i)=>`<g transform="translate(${i*180+20} 20)"><rect width="120" height="60" rx="6" fill="var(--panel-color)" stroke="var(--primary-color)" stroke-width="2"/><text x="60" y="36" text-anchor="middle" fill="var(--text-primary)">${name}</text>${i<2?'<path d="M120 30h58l-8 -6m8 6l-8 6" fill="none" stroke="var(--primary-color)" stroke-width="2"/>':''}</g>`).join(''));
  macro('drawio','Draw.io Diagram','Inspect a process diagram and keep its editable XML.','draw.io',{xml,svg:flow,theme:'auto'},
    'Download the drawing. Use **Review draw.io XML** to check the three stages locally. Optional hosted editing sends the drawing to diagrams.net when enabled.',['gliffy','mermaid']);
  const objects=stages.map((name,i)=>({id:i+2,uid:'rectangle',x:i*180+20,y:20,width:120,height:60,graphic:{Type:'Shape',Text:{html:name}}}));
  for(const i of [2,3])objects.push({id:i+3,graphic:{Type:'Line'},constraints:{startConstraint:{startPositionConstraint:{nodeId:i}},endConstraint:{endPositionConstraint:{nodeId:i+1}}}});
  const grouped={stage:{layers:[{id:9,name:'Editorial'}],objects:[{
    id:1,uid:'group',x:20,y:10,layerId:9,children:objects.map(o=>o.id===2?{...o,links:[{href:'https://commonmark.org/help/'}]}:o)
  }]}};
  example('gliffy','Gliffy diagram','Review how an imported Gliffy drawing will look before converting it.',menu('gliffy','Gliffy diagram'),
    ['### Simple workflow',block('gliffy',{source:JSON.stringify({stage:{objects}})}),
    '### Grouped workflow with an external link',block('gliffy',{source:JSON.stringify(grouped)})],
    'Choose **Review conversion** in Edit mode. Check that Draft connects to Review and then Publish. In the second drawing, choose Editorial and inspect the Draft link to the CommonMark guide. Check the group warning. Acceptance stays disabled until you acknowledge it. Cancel to keep this example reusable. Accepting replaces the block with a Draw.io diagram.',['drawio','excalidraw']);
  const shapes=[['rectangle',10,10,500,80],['rectangle',26,24,95,52],['rectangle',140,24,142,12],['rectangle',140,46,232,8],['rectangle',140,64,200,8],['ellipse',420,30,40,40]];
  const elements=shapes.map(([type,x,y,width,height],i)=>({
    id:'wireframe-'+i,type,x,y,width,height,angle:0,strokeColor:'var(--primary-color)',backgroundColor:'transparent',
    fillStyle:'solid',strokeWidth:2,strokeStyle:'solid',roughness:1,opacity:100,groupIds:[],seed:i+123,version:1,versionNonce:i+300,isDeleted:false,
  }));
  macro('excalidraw','Excalidraw Diagram','Sketch a page layout before writing its content.','excalidraw',
    {elements,theme:'auto',svg:svg('<g stroke="var(--primary-color)" stroke-width="2" fill="none">'+elements.map(({type,x,y,width,height})=>type==='ellipse'?'<circle cx="440" cy="50" r="20"/>':`<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="3"/>`).join('')+'</g>')},
    'Choose **Edit Sketch** and move the round button to the left of the image. Save the sketch and inspect the preview.',['drawio','cardsGrid']);

  section('Connect to services');
  macro('jira-gitlab-issue','Jira / GitLab Issue','Keep a saved issue snapshot beside a decision.','issue',{},
    'Use a configured connection and an issue your readers may see. Fetch the details and check the key and title before saving. This page starts without a connection.',['gitlab-issue-list','assets']);
  macro('gitlab-issue-list','GitLab Issue List','Bring several issues into a planning page.','gitlab',
    {url:'',columns:['key','title','status','assignee']},
    'Select an approved GitLab connection and a project your readers can access. Fetch its issues and compare the list with one issue card. Keep tokens out of pages.',['jira-gitlab-issue','roadmap-planner']);
  macro('assets','Jira Assets','Browse the fields an administrator has approved for an asset view.','assets',{view:''},
    'Requires an approved Jira Assets connection. Choose a suggested name under **Approved view** and select **Apply**. Inspect a key, then enable **Follow references across up to three pages**. Compare the visible links and use **Download results**. Leave this blank on a disconnected installation. Never paste a token here.',['jira-gitlab-issue','page-properties']);
  macro('ai-content','AI Content','Keep a writing prompt together with a generated draft.',null,
    {prompt:'Draft three questions a reviewer could ask about a workshop handout. Focus on clarity, timing and accessibility.'},
    'Generation requires an approved AI provider. Review the prompt before sending it. For an editable paragraph instead, type `/ask` and select **Ask AI**.',['markdown-paste','taskList']);

  const directory=['# Macro Showcase',
    'Pick a block to see it in use. Start in read mode, then select **Edit** to inspect its settings. Use a practice page for changes you want to keep private.',
    'For a quick tour, switch roles in '+link('tabsContainer','Tabs')+', follow a passage from '+link('excerpt','Excerpt Area')+' to '+link('excerpt-include','Excerpt Include')+', then compare totals in '+link('table-report','Live Table Report')+'.'];
  for(const [title,keys] of groups) {
    directory.push('## '+title);
    directory.push(keys.map(key=>{
      const entry=entries.get(key);
      return '- '+link(key,entry.title)+' — '+entry.description;
    }).join('\n'));
  }
  directory.push('## See the blocks together','Visit the [Rich authoring demonstration](page:authoring-demo), [Knowledge directory](page:knowledge-directory) or [Planning and reporting examples](page:planning-demo).');
  directory.push('## Live child list','Open the list below to see Children Display on a page with children.',
    fence({type:'details',attrs:{open:false},content:[
      {type:'detailsSummary',content:[text('Browse every example by title')]},
      {type:'detailsContent',content:[block('children-display',{depth:'1',sortBy:'title',sortOrder:'asc',displayType:'titles'})]},
    ]}));
  // The directory is the reading order, independent of sidebar sorting.
  const order=[...groups.values()].flat();
  const nextButton = key => fence(block('aura-action', key
    ? {title:'Next · '+entries.get(key).title,url:'page:macro-'+key,icon:'arrow-right'}
    : {title:'Back to Macro Showcase',url:'page:macro-showcase',icon:'return'}));
  directory.splice(3,0,nextButton(order[0]));
  const pages=[{key:'macro-showcase',parent:'features-home',markdown:directory.join('\n\n')}];
  for(const [index,key] of order.entries()) {
    const entry=entries.get(key);
    const next=order[index+1];
    const {title,description,insert,demo,exercise,related}=entry;
    const nodes=Array.isArray(demo)?demo:[demo];
    const markdown=['# '+title,description,'## Example',...nodes.map(fence),'## How to insert it',...[insert].flat().map(fence),
      '## Try it yourself',exercise,'## Related macros',
      related.map(other=>link(other,entries.get(other).title)).join(' · '),
      ...(next ? ['[Back to Macro Showcase](page:macro-showcase)'] : []),nextButton(next)].join('\n\n');
    pages.push({key:'macro-'+key,parent:'macro-showcase',markdown});
  }
  return pages;
}
