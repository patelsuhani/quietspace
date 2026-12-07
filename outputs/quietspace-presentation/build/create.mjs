import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Presentation, PresentationFile } from '@oai/artifact-tool';
const skill='/Users/anikabasu/.codex/plugins/cache/openai-primary-runtime/presentations/26.1205.12249/skills/presentations';
const { makeSpeakerNotesParagraphs, finalizePresentation } = await import(pathToFileURL(path.join(skill,'container_tools/artifact_tool_utils.mjs')).href);
const root='/Users/anikabasu/CIS 3390/quietspace/outputs/quietspace-presentation';
const build=path.join(root,'build'), output=path.join(root,'final','QuietSpace-presentation.pptx');
const deck=Presentation.create({slideSize:{width:1280,height:720}});
const C={ink:'#263F34',green:'#416F59',sage:'#DDEADF',pale:'#F6F5EF',muted:'#687D70',light:'#FFFFFF',gold:'#BF8B54',red:'#AE6C62',line:'#D7E1D6'};
const none={style:'solid',fill:'none',width:0};
function shape(slide,geom,x,y,w,h,fill='none',line=none,name='') {return slide.shapes.add({name,geometry:geom,position:{left:x,top:y,width:w,height:h},fill,line});}
function text(slide,value,x,y,w,h,size=22,color=C.ink,bold=false,extra={}) {let s=shape(slide,'textbox',x,y,w,h,'none',none,extra.name||'');s.text=value;s.text.style={typeface:'Helvetica Neue',fontSize:`${size}pt`,color,bold,verticalAlignment:'middle',wrap:'square',insets:0,...extra};return s;}
function base(title,sub='') {let s=deck.slides.add();s.background.fill=C.pale;text(s,title,72,48,1136,75,31,C.ink,true,{name:'Title'});if(sub)text(s,sub,74,127,1120,50,16,C.muted,false,{name:'Subtitle'});return s;}
function note(slide,cues,sources=[]) {slide.speakerNotes.text=makeSpeakerNotesParagraphs({cues,sources});}
function label(slide,n,title,desc,x,y,w){text(slide,n,x,y,45,38,22,C.green,true);text(slide,title,x+50,y,w-50,38,19,C.ink,true);text(slide,desc,x+50,y+45,w-50,75,16,C.muted);}
function line(slide,x1,y1,x2,y2,color=C.line,width=2){shape(slide,'line',x1,y1,x2-x1,y2-y1,'none',{style:'solid',fill:color,width});}
function footer(slide,n){text(slide,'QUIETSPACE',74,670,260,20,9,C.muted,true);text(slide,String(n),1160,670,45,20,9,C.muted,false,{alignment:'right'});}
const code='Source: QuietSpace app implementation, accessed in project workspace';
// Cover
{
 const s=deck.slides.add();s.background.fill=C.pale;let data=await fs.readFile(path.join(build,'cover.png'));s.images.add({blob:data,contentType:'image/png',alt:'Illustration of an empty library study table',fit:'cover',position:{left:0,top:0,width:1280,height:720}});
 text(s,'QUIETSPACE',75,87,500,34,12,C.green,true);text(s,'A quieter place\nto focus',75,204,550,150,40,C.ink,true,{name:'Title'});text(s,'Privacy-conscious study space information',77,386,455,70,19,C.muted);text(s,'CIS 3990',77,622,300,28,12,C.ink,true);note(s,['Introduce the problem: students can waste time searching for a study environment that fits their needs. QuietSpace shares a room condition while keeping sound analysis on the user’s device.'],['Cover image: generated illustration; not a photo of the research setting.']);
}
// 2
{
 const s=base('Finding the right study space takes time','Noise can change even when a room looks available');
 text(s,'The question',78,225,320,32,15,C.green,true);text(s,'Where can I focus\nright now?',78,271,555,130,34,C.ink,true);
 line(s,700,225,700,518);text(s,'Our approach',755,230,420,35,18,C.green,true);text(s,'Share a simple picture of a room’s current sound conditions.',755,284,420,120,23,C.ink);text(s,'Quiet   /   Moderate   /   Busy',755,452,440,40,15,C.muted,true);footer(s,2);note(s,['QuietSpace helps users make an informed choice about a study room. The display is a shared estimate, not a guarantee of quiet or a measurement of occupancy.'],[code]);
}
// 3
{
 const s=base('A simple flow for students','Room updates can be entered manually or contributed with permission');
 label(s,'01','Enter a room','Type the room code shared by your group',75,235,520);label(s,'02','Explore','See the current room consensus and recent counts',670,235,525);label(s,'03','Contribute','Choose a condition or start automatic sensing',75,420,520);label(s,'04','Check again','View updates from people in the same room',670,420,525);footer(s,3);note(s,['A room code identifies the shared room. Users can contribute a manual assessment, or explicitly start microphone sensing. Explore reflects the most recent active reports.'],[code]);
}
// 4
{
 const s=base('How automatic sensing works','The microphone is optional and audio stays on the device');
 const xs=[80,370,660,950]; const heads=['Listen','Classify','Smooth','Share'];const bodies=['With permission, the phone captures a short audio window','The phone estimates the room condition from sound','Recent estimates must show enough agreement','A room condition and update time are sent to Firebase'];
 for(let i=0;i<4;i++){shape(s,'ellipse',xs[i],225,54,54,C.sage);text(s,String(i+1),xs[i],225,54,54,20,C.green,true,{alignment:'center'});text(s,heads[i],xs[i],305,240,43,22,C.ink,true);text(s,bodies[i],xs[i],366,235,125,16,C.muted);if(i<3)line(s,xs[i]+70,252,xs[i+1]-26,252,C.green,2);}
 footer(s,4);note(s,['Audio windows are processed in memory on the device. The selected classifier produces an estimate approximately every five seconds. The app shares a smoothed condition when recent samples agree, at most about once every 30 seconds.'],[code]);
}
// 5
{
 const s=base('Four experimental ways to classify sound','Each produces a quiet, moderate, or busy estimate');
 const items=[['RMS loudness','Uses the average strength of the sound'],['Peak loudness','Looks at the strongest moment in the window'],['YAMNet speech','Uses a model’s speech-related scores'],['YAMNet events','Uses speech and other sound-event scores']];
 for(let i=0;i<4;i++){let y=220+i*90;text(s,'0'+(i+1),78,y,60,38,15,C.green,true);text(s,items[i][0],145,y,375,38,20,C.ink,true);text(s,items[i][1],540,y,600,38,18,C.muted);line(s,78,y+67,1185,y+67);}
 footer(s,5);note(s,['The four methods are exploratory baselines chosen for this prototype. YAMNet is an on-device audio-event model; its scores are mapped to simple conditions. These thresholds are not calibrated decibel measurements or proven classifications of study comfort.'],[code,'TensorFlow YAMNet overview: https://www.tensorflow.org/hub/tutorials/yamnet']);
}
// 6
{
 const s=base('Recent agreement steadies the room update','One brief sound does not have to determine the shared result');
 text(s,'On one phone',76,222,400,36,17,C.green,true);const vals=[['Quiet',C.green],['Quiet',C.green],['Busy',C.red],['Quiet',C.green],['Quiet',C.green]];vals.forEach((v,i)=>{let x=82+i*110;shape(s,'ellipse',x,294,22,22,v[1]);text(s,v[0],x,334,95,35,14,C.ink,true)});text(s,'4 of 5 estimates agree',82,416,500,46,22,C.ink,true);text(s,'Recent samples are checked every ~5 seconds',82,466,540,42,15,C.muted);
 line(s,690,220,690,534);text(s,'Across the room',740,222,420,36,17,C.green,true);text(s,'The app counts recent reports and shows the most common condition.',740,291,420,125,22,C.ink);text(s,'A tie is shown as mixed.',740,461,420,40,16,C.muted);footer(s,6);note(s,['On a device, at least three recent samples are needed and at least 60 percent must agree before an update is sent. Up to five recent samples are considered. Across devices, the app counts reports less than 30 minutes old and shows mixed if the leading categories tie. This rolling method is not identical to the older laptop baseline experiment.'],[code]);
}
// 7
{
 const s=base('Privacy and ethical design','The prototype limits what is collected and shared');
 const left=[['Choice','Microphone sensing starts only when a user enables it'],['On-device processing','Raw microphone audio stays in memory on the phone'],['Minimal sharing','Firebase receives a condition and update time']];
 const right=[['Anonymous sign-in','A generated account ID is used, not a student name'],['Research data','Optional observations stay on device until exported'],['A real limit','Anyone with a room code can read its reports']];
 [left,right].forEach((arr,col)=>arr.forEach((item,i)=>{let x=80+col*600,y=222+i*128;text(s,item[0],x,y,505,32,18,C.green,true);text(s,item[1],x,y+39,505,58,17,C.ink);}));
 footer(s,7);note(s,['The app does not upload raw microphone audio. Anonymous authentication still uses an account identifier, and timestamps and room codes can provide context, so it is not complete anonymity. Room codes are not passwords. Research mode can store sound features and timestamps locally when enabled. Explain this limitation rather than promising complete privacy.'],[code,'Security policy: app/firestore.rules']);
}
// 8
{
 const s=base('The technology in plain language','One codebase supports the interface, sensing and room updates');
 const lines=[['Expo + React Native','Builds the app for phones and web'],['YAMNet','Recognizes likely sound events on the phone'],['Firebase','Connects users and stores room updates'],['Research Mode','Records optional measurements for CSV export']];
 lines.forEach((v,i)=>{let y=220+i*87;text(s,v[0],80,y,390,39,20,C.ink,true);text(s,v[1],490,y,650,45,18,C.muted);line(s,80,y+68,1185,y+68);});footer(s,8);note(s,['The mobile app uses Expo and React Native. Firebase provides anonymous authentication and Firestore listeners for the shared room view. YAMNet runs locally through TensorFlow Lite. The web view supports manual room updates; automatic sensing is native-only in this prototype.'],[code]);
}
// 9
{
 const s=base('Baseline trials show a tradeoff','Laptop trials: aggregated alerts were fewer but detected noise later');
 text(s,'False alerts in quiet-target trials',80,218,650,35,18,C.ink,true);text(s,'27 trials',80,257,330,24,12,C.muted);
 const data=[['Instantaneous',300,C.green],['Aggregated',3,C.gold]];data.forEach((v,i)=>{let y=307+i*85;text(s,v[0],80,y,175,36,16,C.ink);shape(s,'rect',260,y+4,Number(v[1])*1.35,26,v[2]);text(s,String(v[1]),Math.max(280+Number(v[1])*1.35,300),y,90,36,18,C.ink,true);});
 line(s,760,220,760,530);text(s,'Detection delay',805,220,390,35,18,C.ink,true);text(s,'0.25 s',805,290,250,55,32,C.green,true);text(s,'instantaneous median',805,348,350,30,15,C.muted);text(s,'3.6 s',805,403,250,55,32,C.gold,true);text(s,'aggregated median',805,461,350,30,15,C.muted);
 text(s,'Laptop baseline only; 14 usable noisy-trial timings per method. Alert counts are not accuracy.',80,613,1100,25,10,C.muted);footer(s,9);note(s,['For 27 trials labeled Quiet, the workbook lists 300 instantaneous and 3 aggregated false alerts. For noisy trials, 14 records per method had usable detection times after excluding a trial flagged as already noisy at event start and trials without data. The dataset contains 51 measured trials of 54 planned; three two-person conversation trials have no measurements. These measurements are from laptop microphones and compare the older instantaneous and aggregated baseline methods, not the app’s four newer classifiers.'],['Source: CIS3990 Quiet Study Experiment Workbook, Baseline Trials, rows 5–59.']);
}
// 10
{
 const s=base('What works today and what needs study');
 text(s,'Implemented',80,230,490,38,20,C.green,true);text(s,'Room entry and live updates\n\nManual and automatic contributions\n\nResearch logs and CSV export',80,293,500,240,19,C.ink);
 line(s,680,215,680,555);text(s,'Still experimental',740,230,480,38,20,C.gold,true);text(s,'Classifier thresholds need calibration\n\nBackground sensing needs locked-phone testing\n\nBattery and multi-device studies remain',740,293,465,240,19,C.ink);footer(s,10);note(s,['The app has run on an iPhone, but the most recent changes need their own rebuild and validation. Background capture and network delivery are requested through an opt-in setting, not guaranteed by the operating system. No battery or multi-device conclusions are claimed.'],[code]);
}
// 11 completely blank for user video
{let s=deck.slides.add();s.background.fill='#FFFFFF';shape(s,'rect',0,0,1280,720,'#FFFFFF');}
// 12
{
 const s=deck.slides.add();s.background.fill=C.ink;text(s,'QuietSpace',80,125,900,95,42,C.light,true,{name:'Title'});text(s,'A shared view of study-space sound,\nwith privacy built into the flow',82,260,800,125,25,'#DBE9DA');text(s,'Questions?',83,500,500,60,21,C.light,true);note(s,['Close by returning to the project goal: help students choose where to study while keeping raw sound on the device. Invite questions about the privacy design, the early baseline results and next experiments.'],[code]);
}
await fs.mkdir(build,{recursive:true});
for(let i=0;i<deck.slides.items.length;i++){const png=await deck.export({slide:deck.slides.items[i],format:'png',scale:0.7});await fs.writeFile(path.join(build,`slide-${String(i+1).padStart(2,'0')}.png`),new Uint8Array(await png.arrayBuffer()));}
const draft=path.join(build,'draft.pptx');await (await PresentationFile.exportPptx(deck)).save(draft);
const result=await finalizePresentation({workspaceDir:root,candidatePath:draft,finalPath:output,pythonExecutable:'/Users/anikabasu/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3',integrityValidatorPath:path.join(skill,'container_tools/inspect_presentation_package_integrity.py'),layoutValidatorPath:path.join(skill,'container_tools/inspect_presentation_layout_geometry.py'),layoutArgs:['--expected-slide-size-emu','12192000,6858000'],fontPolicy:{basis:'design',families:['Helvetica Neue']},verifyArtifactToolImport:true,receiptPath:path.join(build,'validation.json')});
console.log(JSON.stringify(result));
