import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { getSchema, type JSONContent } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { Table as BaseTable } from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import { MacroBlock } from './extensions/MacroBlock';
import { CalloutPanel } from './extensions/CalloutPanel';
import { InlineStatus } from './extensions/InlineStatus';
import { InlineDate } from './extensions/InlineDate';
import { Details, DetailsSummary, DetailsContent } from './extensions/Details';
import { CardsGrid, CardItem, TabsContainer, TabItem } from './extensions/LayoutNodes';
import { LayoutSection } from './extensions/LayoutSection';
import { LayoutColumn } from './extensions/LayoutColumn';
import { Excerpt } from './extensions/Excerpt';
import { Mention } from './extensions/Mention';
import { NoFormatPanel } from './extensions/NoFormatPanel';
import { TableOfContents } from './extensions/TableOfContents';
import { CustomTableCell, CustomTableHeader } from './extensions/CustomTableExtensions';
import { CustomImage } from './extensions/CustomImage';

vi.mock('../components/MacroBlockView', () => ({ MacroBlockView: () => null }));
const directory=path.resolve(import.meta.dirname,'../../../examples/kollab-team');
const data=JSON.parse(fs.readFileSync(path.join(directory,'generated/content.json'),'utf8'));
const manifest=JSON.parse(fs.readFileSync(path.join(directory,'generated/manifest.json'),'utf8'));
const Table=BaseTable.extend({addAttributes(){return {...this.parent?.(),tableId:{default:null}};}});
const schema=getSchema([StarterKit,TaskList,TaskItem,Table,TableRow,CustomTableCell,CustomTableHeader,MacroBlock,CalloutPanel,InlineStatus,InlineDate,Details,DetailsSummary,DetailsContent,CardsGrid,CardItem,TabsContainer,TabItem,LayoutSection,LayoutColumn,Excerpt,Mention,NoFormatPanel,TableOfContents,CustomImage]);
const docs=new Map<string,JSONContent>(data.tables.documents.map((d:{id:string;content:string})=>[d.id,JSON.parse(d.content)]));
function walk(node:JSONContent, visit:(node:JSONContent)=>void){visit(node);node.content?.forEach(child=>walk(child,visit));}

// Include both individual renderer branches and grouped workspace renderers.
const implementation=fs.readFileSync(path.resolve(import.meta.dirname,'../components/MacroBlockView.tsx'),'utf8');
const viewport=implementation.split('const renderViewport =')[1].split('return (\n      <NodeViewWrapper')[0];
const renderers=new Set([...viewport.matchAll(/\btype\s*===\s*["']([\w-]+)["']/g)].map(m=>m[1]));
for(const group of viewport.matchAll(/\[([\s\w"',-]+)\]\.includes\(type\)/g)){
 for(const item of group[1].matchAll(/["']([\w-]+)["']/g))renderers.add(item[1]);
}
type Page={id:string; key:string; parent:string; url:string; project:string; title:string};
const pages:Page[]=data.pages;
const examples=pages.filter(p=>p.parent==='macro-showcase');
const directoryPage=pages.find(p=>p.key==='macro-showcase')!;
const exampleDoc=(key:string)=>docs.get(examples.find(p=>p.key==='macro-'+key)!.id)!;
function links(doc:JSONContent){
 const result=new Set<string>();
 walk(doc,node=>{
  if(node.attrs?.type==='aura-action')result.add(node.attrs.config.url);
  for(const mark of node.marks??[])if(mark.type==='link')result.add(mark.attrs?.href);
 });
 return result;
}

describe('maintained Kollab handbook',()=>{
 it('follows directory order exactly once and returns to the showcase',()=>{
  const tour=[directoryPage,...examples];
  const listed:string[]=[];
  for(const list of docs.get(directoryPage.id)!.content!.filter(n=>n.type==='bulletList')){
   listed.push(...links(list));
  }
  expect(listed).toEqual(examples.map(page=>page.url));
  tour.forEach((page,index)=>{
   const nodes=docs.get(page.id)!.content!;
   const buttons=nodes.filter(n=>n.attrs?.type==='aura-action' && n.attrs.config.icon);
   const next=tour[index+1];
   expect(buttons,page.title).toHaveLength(1);
   expect(buttons[0].attrs?.config).toEqual(next
    ? {icon:'arrow-right',title:'Next · '+next.title,url:next.url}
    : {icon:'return',title:'Back to Macro Showcase',url:directoryPage.url});
   if(index)expect(nodes.at(-1)).toBe(buttons[0]);
  });
 });
 it('gives every renderer and native block a dedicated, linked example',()=>{
  expect(directoryPage.parent).toBe('features-home');
  const index=links(docs.get(directoryPage.id)!);
  const native=['calloutPanel','inlineStatus','inlineDate','taskList','details','noFormatPanel','codeBlock','cardsGrid','tabsContainer','layoutSection','customImage','tableOfContents','excerpt','table','mention'];
  const keys=[...renderers,...native].map(type=>'macro-'+type);
  expect(examples.map(p=>p.key).sort()).toEqual(keys.sort());
  const commands=fs.readFileSync(path.resolve(import.meta.dirname,'../components/EditorCanvas.tsx'),'utf8');
  const commandList=commands.split('const commands: SlashCommandItem[] = [')[1].split('const templateCommands')[0];
  for(const match of commandList.matchAll(/type:\s*"macroBlock",\s*attrs:\s*\{\s*type:\s*"([\w-]+)"|^\s*\["([\w-]+)",\s*"[^"]+",\s*"/gm)){
   expect(keys).toContain('macro-'+(match[1]??match[2]));
  }
  for(const page of examples){
   const type=page.key.slice(6);
   expect(page.project).toBe('features');
   expect(index.has(page.url),page.key).toBe(true);
   const doc=docs.get(page.id)!;
   const targets=links(doc);
   expect(targets.has(directoryPage.url),page.key).toBe(true);
   expect(examples.some(other=>other!==page && targets.has(other.url)),page.key).toBe(true);
   const headings=doc.content!.filter(n=>n.type==='heading').map(n=>n.content?.[0].text);
   expect(headings).toEqual(expect.arrayContaining(['Example','How to insert it','Try it yourself','Related macros']));
   const kinds=new Set<string>();
   walk(doc,node=>{
    if(node.attrs?.type==='aura-action' && node.attrs.config.icon)return;
    kinds.add(node.type==='macroBlock'?node.attrs?.type:node.type);
   });
   expect(kinds.has(type),page.title).toBe(true);
   if(type!=='page-properties')expect(kinds.has('page-properties')).toBe(false);
  }
 });
 it('keeps the interactive exercises wired to working data',async()=>{
  const config=(key:string)=>exampleDoc(key).content!.find(n=>n.attrs?.type===key)!.attrs!.config;
  expect(config('excerpt-include').pageId).toBe(examples.find(p=>p.key==='macro-excerpt')!.id);
  expect(config('page-properties').properties).toContainEqual(expect.objectContaining({key:config('page-properties-report').key}));
  expect(exampleDoc('calloutPanel').content!.filter(n=>n.type==='calloutPanel').map(n=>n.attrs?.type).sort()).toEqual(['check','error','info','note','tip','warning']);
  for(const kind of ['poll','survey','form'])expect(config(kind).workshopExample).toBe(true);
  const tabIds=new Set<string>();
  walk(exampleDoc('tabsContainer'),n=>{if(n.type==='tabItem')tabIds.add(n.attrs?.tabId)});
  expect(tabIds.has('review-1')).toBe(true);
  expect(exampleDoc('excerpt').content!.filter(n=>n.type==='excerpt').map(n=>n.attrs?.excerptId)).toEqual(['arrival','departure']);
  const ids=['poll','survey','form'].map(k=>config(k).blockId);
  expect(new Set(ids).size).toBe(3);
  for(const id of ids)expect(id).toMatch(/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
  const {evaluator}=await import('../components/workspace/calculations');
  const sheets=structuredClone(config('workbook').sheets);
  expect(evaluator(sheets)(sheets[0],3,3)).toBe('16');
  const outputs=()=>[4,5,6].map(row=>evaluator(sheets)(sheets[0],row,3));
  expect(outputs()).toEqual(['2','1.6','4']);
  sheets[0].rows[1][1]='8';
  expect(outputs()).toEqual(['2','1.67','0']);
  expect(evaluator(sheets)(sheets[0],3,3)).toBe('20');
  const report=config('table-report');
  const source=schema.nodeFromJSON(exampleDoc('table-report')).toJSON().content.find((n:JSONContent)=>n.type==='table');
  expect(source.attrs.tableId).toBe(report.tableId);
  const [header,...body]=source.content;
  const columns=header.content.map((cell:JSONContent)=>cell.attrs?.columnId);
  const rows=body.map((row:JSONContent)=>row.content!.map((cell:JSONContent)=>schema.nodeFromJSON(cell).textContent));
  const {pivot,combine}=await import('../components/workspace/tableMath');
  const roomTable=exampleDoc('table-report').content!.find(n=>n.attrs?.tableId===report.secondary)!;
  const [roomHeader,...roomRows]=roomTable.content!;
  const values=(n:JSONContent)=>n.content!.map(c=>schema.nodeFromJSON(c).textContent);
  const joined=combine({ids:columns,columns:values(header),rows},{ids:roomHeader.content!.map(cell=>cell.attrs?.columnId),columns:values(roomHeader),rows:roomRows.map(values)},report.mode,report.leftKey,report.rightKey);
  expect(joined.rows.map(row=>row.at(-1))).toEqual(['Library','Library','Studio','Studio']);
  expect(pivot(rows,columns.indexOf(report.group),columns.indexOf(report.measure),report.agg)).toEqual([{name:'Writing',value:25},{name:'Review',value:30}]);
  const {convertGliffy}=await import('../components/workspace/gliffy');
  expect(convertGliffy(config('gliffy').source).issues).toEqual([]);
  const grouped=convertGliffy(exampleDoc('gliffy').content!.filter(n=>n.attrs?.type==='gliffy')[1].attrs?.config.source);
  expect(grouped.issues[0]).toMatch(/Flattened group/);
  expect(grouped.xml).toContain('Editorial');
  expect(grouped.xml).toContain('https://commonmark.org/help/');
 });
 it('accepts every page and template in the real editor schema without dropping nodes',()=>{
  expect(docs.size).toBeGreaterThanOrEqual(50);
  for(const [id,doc] of docs){
   const loaded=schema.nodeFromJSON(doc);expect(()=>loaded.check(),id).not.toThrow();
   const before:string[]=[];const after:string[]=[];walk(doc,n=>{if(n.type!=='text')before.push(n.type??'');});walk(loaded.toJSON(),n=>{if(n.type!=='text')after.push(n.type??'');});expect(after,id).toEqual(before);
   const words=(value:JSONContent)=>{let result='';walk(value,n=>{if(n.text)result+=n.text;});return result;};expect(words(loaded.toJSON()),id).toBe(words(doc));
  }
  for(const row of data.tables.templates)expect(()=>schema.nodeFromJSON(JSON.parse(row.content)).check()).not.toThrow();
 });
 it('resolves page links, excerpts, attachments, hierarchy, and macro types',()=>{
  const urls=new Set(data.pages.map((p:{url:string})=>p.url));
  const attachments=new Map(data.tables.attachments.map((a:{id:string;document_id:string})=>[a.id,a.document_id]));
  for(const row of data.tables.documents){
   if(row.parent_id)expect(docs.has(row.parent_id),row.title).toBe(true);
   walk(docs.get(row.id)!,node=>{
    for(const mark of node.marks??[])if(mark.type==='link'&&String(mark.attrs?.href).startsWith('/'))expect(urls.has(mark.attrs?.href),`${row.title}: ${mark.attrs?.href}`).toBe(true);
    if(node.type!=='macroBlock')return;
    const type=node.attrs?.type;expect(renderers.has(type),`renderer: ${type}`).toBe(true);
    const c=node.attrs?.config??{};
    for(const key of ['primaryCtaUrl','secondaryCtaUrl'])if(c[key])expect(urls.has(c[key])).toBe(true);
    if(type==='single-attachment')expect(attachments.get(c.attachmentId)).toBe(row.id);
    if(type==='excerpt-include'){
     const source=docs.get(c.pageId);expect(source).toBeDefined();let found=false;
     walk(source!,n=>{if(n.type==='excerpt'&&n.attrs?.excerptId===c.excerptId)found=true;});expect(found,`excerpt ${c.excerptId}`).toBe(true);
    }
   });
  }
  expect(manifest.nodeInventory.filter((x:{type:string})=>x.type.startsWith('macro:')).length).toBeGreaterThanOrEqual(20);
 });
 it('parses every Mermaid diagram with the installed renderer',async()=>{
  const {default:mermaid}=await import('mermaid');mermaid.initialize({startOnLoad:false,securityLevel:'strict'});
  const failures:string[]=[];
  for(const [id,doc] of docs){const codes:string[]=[];walk(doc,n=>{if(n.type==='macroBlock'&&n.attrs?.type==='mermaid')codes.push(n.attrs.config.code);});for(const code of codes){try{await mermaid.parse(code);}catch(error){failures.push(`${data.tables.documents.find((row:{id:string})=>row.id===id).title}: ${String(error)}`);}}}
  expect(failures).toEqual([]);
 });
 it('keeps source and attachment hashes current',()=>{
  const root=path.resolve(directory,'../..');
  for(const [file,expected] of Object.entries(manifest.sourceHashes)){
   const actual=crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex');expect(actual,`${file}: run build.mjs`).toBe(expected);
  }
  for(const asset of data.assets){const bytes=fs.readFileSync(path.join(directory,asset.source));expect(bytes.length).toBe(asset.size);expect(crypto.createHash('sha256').update(bytes).digest('hex')).toBe(asset.sha256);}
 });
 it('populates queryable properties and creates no credentials or external connections in source',()=>{
  for(const [id,doc] of docs)walk(doc,n=>{if(n.type==='macroBlock'&&n.attrs?.type==='page-properties')for(const prop of n.attrs.config.properties)expect(data.tables.document_properties).toContainEqual(expect.objectContaining({document_id:id,property_key:prop.key,property_value:prop.value}));});
  expect(data.tables.users).toBeUndefined();expect(data.tables.integrations).toBeUndefined();expect(data.tables.system_settings).toBeUndefined();
  expect(new Set(data.tables.projects.map((x:{name:string})=>x.name))).toEqual(new Set(['Features','Technical Implementation','Training & Workshops']));
 });
});
