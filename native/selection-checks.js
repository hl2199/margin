(() => {
  const pause = () => new Promise(resolve => { window.selectionContinue = resolve; });
  const key = (key, shiftKey = false) => document.querySelector('.cm-content').dispatchEvent(new KeyboardEvent('keydown', {key,shiftKey,bubbles:true,cancelable:true}));
  const point = (word, edge='end', selector='.cm-content') => {
    const walker=document.createTreeWalker(document.querySelector(selector),NodeFilter.SHOW_TEXT);let node;
    while(node=walker.nextNode()) {
      const at=node.textContent.indexOf(word);if(at<0)continue;
      const range=document.createRange();range.setStart(node,edge==='start'?at:at+word.length-1);range.setEnd(node,edge==='start'?at+1:at+word.length);
      const r=range.getBoundingClientRect();
      return {rect:{left:r.left,right:r.right,top:r.top,bottom:r.bottom},text:node.textContent,at,element:node.parentElement,x:edge==='start'?r.left+1:r.right-1,y:r.top+r.height/2};
    }
    throw Error('Missing text: '+word);
  };
  function mouse(point,type='mousedown',detail=1,shiftKey=false) {
    const event={button:0,buttons:type==='mouseup'?0:1,detail,shiftKey,clientX:point.x,clientY:point.y,bubbles:true,cancelable:true};
    (type==='mouseup'?document:point.element).dispatchEvent(new MouseEvent(type,event));
  }
  // A drawn selection sits behind the text; shading at most half opaque shows it.
  const opaque=color=>{const m=color.match(/rgba?\(([^)]+)\)/);if(!m)return color!=='transparent';const parts=m[1].split(/[\s,\/]+/).filter(Boolean);return (parts.length>3?parseFloat(parts[3]):1)>=0.5;};
  let pointerEvidence=null;
  const click=(word,detail=1,shift=false,selector='.cm-content')=>{const p=point(word,'end',selector); const caret=document.caretRangeFromPoint(p.x,p.y); const root=p.element.closest('pre')?.querySelector('code') || p.element.closest('[data-source-line]'); let before=null; if(caret&&root?.contains(caret.startContainer)){const r=document.createRange();r.selectNodeContents(root);r.setEnd(caret.startContainer,caret.startOffset);before=r.toString();} pointerEvidence={rect:p.rect,text:p.text,at:p.at,word,x:p.x,y:p.y,root:root?.outerHTML,before,caretText:caret?.startContainer.textContent,caretOffset:caret?.startOffset}; mouse(p,'mousedown',detail,shift);mouse(p,'mouseup',detail,shift);};
  function snapshot() {
    const selection=window.getSelection(), parent=selection.focusNode?.parentElement;
    return {pointerEvidence,source:window.margin.getText(),selected:selection.toString(),focusText:selection.focusNode?.textContent,focusOffset:selection.focusOffset,anchorText:selection.anchorNode?.textContent,anchorOffset:selection.anchorOffset,nativeBackground:parent?getComputedStyle(parent,'::selection').backgroundColor:null,drawnHighlights:document.querySelectorAll('.cm-selectionBackground').length,selectionLayer:!!document.querySelector('.cm-selectionLayer'),opaqueTextBackgrounds:Array.from(document.querySelectorAll('.md-code-line,.md-code,.md-highlight')).map(element=>({image:getComputedStyle(element).backgroundImage,color:getComputedStyle(element).backgroundColor})),sourceBackground:parent?getComputedStyle(parent.closest('.cm-line')||parent).backgroundImage:null};
  }
  window.selectionRun=async(width,zoom)=>{
    window.selectionResult=null;const results=[];
    const check=(name,passed,evidence)=>results.push({name,passed:!!passed,width,zoom,...evidence});
    async function setup(source,edit=false) {
      window.margin.loadDocument({text:source,name:'selection.md',dirty:false});
      if(edit){window.margin.command('selectAll');key('ArrowLeft');}
      await pause();
    }
    const fixtures=[
      ['paragraph','alpha beta gamma','beta'],
      ['heading','## alpha beta gamma','beta'],
      ['bold','alpha **beta** gamma','beta'],
      ['italic','alpha *beta* gamma','beta'],
      ['strike','alpha ~~beta~~ gamma','beta'],
      ['highlight','alpha ==beta== gamma','beta'],
      ['inline code','alpha `beta` gamma','beta'],
      ['after link','[alpha](https://beta.invalid) beta gamma','beta'],
      ['quote','> alpha beta gamma','beta'],
      ['list','- alpha\n- beta gamma','beta'],
      ['task','- [x] alpha\n- [ ] beta gamma','beta'],
      ['table header','| alpha | beta |\n| --- | --- |\n| gamma | delta |','beta'],
      ['table cell','| alpha | gamma |\n| --- | --- |\n| delta | beta |','beta'],
      ['formatted table cell','| alpha | gamma |\n| --- | --- |\n| delta | **beta** |','beta'],
      ['table repeated cell','| alpha | gamma |\n| --- | --- |\n| beta | beta |','beta','td:last-child'],
      ['table without outer pipes','alpha | gamma\n--- | ---\ndelta | beta','beta'],
      ['table escaped pipe','| alpha | gamma |\n| --- | --- |\n| del\\|ta | beta |','beta'],
      ['table empty first cell','| alpha | gamma |\n| --- | --- |\n| | beta |','beta'],
      ['table inline code','| alpha | gamma |\n| --- | --- |\n| delta | `beta` |','beta'],
      ['code fence','```text\nalpha\nbeta gamma\n```','beta'],
      ['indented code','    alpha\n    beta gamma','beta'],
      ['frontmatter','---\nname: beta\n---\n\nalpha','beta'],
      ['CRLF table','| alpha | gamma |\r\n| --- | --- |\r\n| delta | beta |','beta']
    ];
    for(const [name,source,word,selector] of fixtures) {
      await setup(source);click(word,2,false,selector);await pause();const after=snapshot();
      const at=name==='after link'||name==='table repeated cell'?source.lastIndexOf(word):source.indexOf(word);
      window.margin.command('bold');const edited=window.margin.getText();
      check('Double-click selects correct '+name+' word',edited===source.slice(0,at)+'**'+word+'**'+source.slice(at+word.length),{source,after,edited});
    }
    for(const [name,source] of [...fixtures.filter(([name])=>['table cell','code fence','frontmatter','inline code','bold','heading','quote','list'].includes(name)),['math','$$\nx^2 + y^2\n$$'],['diagram','```mermaid\ngraph LR\nAlpha --> Beta\n```']]) {
      await setup(source,true);window.margin.command('selectAll');await pause();
      const after=snapshot();
      // Tables stay rendered under a document selection; their source is still what is selected and copied.
      check('Select all preserves '+name+' source',after.source===source&&(name==='table cell'?after.selected.includes('delta'):after.selected.replace(/\r\n/g,'\n')===source.replace(/\r\n/g,'\n')),{source,after});
      if (['inline code','highlight','table cell','code fence','frontmatter','math','diagram'].includes(name)) check('Selection stays visible over '+name+' backgrounds',(after.nativeBackground!=='rgba(0, 0, 0, 0)'&&after.nativeBackground!=='transparent')||(after.selectionLayer&&!after.opaqueTextBackgrounds.some(bg=>bg.image!=='none'||opaque(bg.color))),{source,after});
    }
    const across='Before words.\n\n| Header | Column |\n| --- | --- |\n| Cell | Value |\n\nAfter words.';
    await setup(across);click('Before');click('After',1,true);await pause();let after=snapshot();
    window.margin.command('bold');let edited=window.margin.getText();
    check('Shift-click spans table and neighboring paragraphs',edited===across.replace('Before','Before**').replace('After','After**'),{source:across,after,edited});
    await setup(across);let start=point('Before');mouse(start);await pause();let end=point('After');mouse(end,'mousemove');mouse(end,'mouseup');await pause();after=snapshot();
    window.margin.command('bold');edited=window.margin.getText();
    check('Dragging spans table and neighboring paragraphs',edited===across.replace('Before','Before**').replace('After','After**'),{source:across,after,edited});
    await setup(across);click('Before');await pause();start=point('Before');mouse(start);end=point('After');mouse(end,'mousemove');mouse(end,'mouseup');await pause();after=snapshot();
    window.margin.command('bold');edited=window.margin.getText();
    check('Dragging from already editable text into preview retains exact endpoints',edited===across.replace('Before','Before**').replace('After','After**'),{source:across,after,edited});
    await setup(across);click('After');click('Before',1,true);await pause();after=snapshot();
    window.margin.command('bold');edited=window.margin.getText();
    check('Reverse Shift-click spans table and paragraphs',edited===across.replace('Before','Before**').replace('After','After**'),{source:across,after,edited});
    const header='| Item | Description |\n| --- | --- |\n| Apple | Fruit |';
    await setup(header);start=point('Description');mouse(start);mouse(start,'mouseup');await pause();
    end={...start,element:document.elementFromPoint(start.x,start.y)};mouse(end,'mousedown',2);mouse(end,'mouseup',2);await pause();after=snapshot();
    check('Real double-click sequence selects the word in the table cell being edited',after.selected==='Description'&&document.activeElement?.isContentEditable&&document.activeElement.closest('.table-widget')&&after.source===header,{source:header,after});
    end={...start,element:document.elementFromPoint(start.x,start.y)};mouse(end,'mousedown',3);mouse(end,'mouseup',3);await pause();after=snapshot();
    check('Triple-click selects the whole table cell',after.selected==='Description'&&after.source===header,{source:header,after});
    const table='| Header | Column |\n| --- | --- |\n| Cell | Value |';
    await setup(table);start=point('Cell');mouse(start);mouse(start,'mouseup');await pause();
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}));await pause();
    document.execCommand('insertText',false,'s');await pause();after=snapshot();
    check('Tab moves to the next cell, where typing edits its Markdown',after.source===table.replace('Value','Values')&&document.activeElement?.textContent==='Values',{source:table,after});
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'a',metaKey:true,bubbles:true,cancelable:true}));await pause();after=snapshot();
    check('Command-A in a table cell selects only that cell',after.selected==='Values'&&window.margin.selectionState().anchor===window.margin.selectionState().head,{after});
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));await pause();await pause();after=snapshot();
    check('Escape leaves the table and renders every cell again',!document.querySelector('.table-widget [contenteditable="true"]')&&document.activeElement?.classList.contains('cm-content')&&after.source===table.replace('Value','Values'),{after});
    const linked='alpha [beta](https://example.com) gamma';
    await setup(linked);let opened=null;const openLink=window.margin.openLink;window.margin.openLink=href=>{opened=href;};
    start=point('beta');mouse(start);mouse(start,'mouseup');await pause();window.margin.openLink=openLink;
    check('Clicking a rendered link opens it without editing',opened==='https://example.com'&&window.margin.getText()===linked,{source:linked,opened});
    // Scrolling while the button is held (wheel, trackpad or auto-scroll at the edge)
    // extends the selection to whatever is under the pointer, and rendered elements
    // keep their size until the drag ends.
    const long=Array.from({length:30},(_,i)=>`## Part ${i}\n\nWords ${i} with **bold** and $x_${i}$.\n\n$$\n\\sum_{k=0}^{${i}} k\n$$\n`).join('\n');
    await setup(long);window.margin.setSelection(0);await pause();
    const scroller=document.querySelector('.cm-scroller');scroller.scrollTop=0;await pause();
    start=point('Words 1','start');mouse(start);await pause();
    const pressed=window.margin.selectionState(),blocks=document.querySelectorAll('.block-preview').length;
    const heads=[];
    for(let i=0;i<12;i++){scroller.scrollTop+=60;for(let j=0;j<3;j++)await pause();heads.push(window.margin.selectionState().head);}
    const during=window.margin.selectionState(),blocksDuring=document.querySelectorAll('.block-preview').length;
    document.dispatchEvent(new MouseEvent('mousemove',{button:0,buttons:1,clientX:start.x+1,clientY:start.y+1,bubbles:true}));await pause();
    const nudged=window.margin.selectionState();
    mouse({...start,x:start.x+1,y:start.y+1},'mouseup');await pause();await pause();
    const released=window.margin.selectionState();
    check('Scrolling during a drag extends the selection to the text under the pointer',during.anchor===pressed.anchor&&during.head>pressed.anchor+150&&heads.every((h,i)=>!i||h>=heads[i-1]),{pressed,during,heads});
    check('Nudging the pointer after scrolling keeps the scrolled selection',nudged.anchor===pressed.anchor&&nudged.head>=during.head-40,{during,nudged});
    check('Rendered blocks stay drawn while dragging through them',blocksDuring>=blocks-1,{blocks,blocksDuring});
    check('Releasing the drag keeps the selection',released.anchor===nudged.anchor&&released.head===nudged.head,{nudged,released});
    // An element whose source the caret revealed keeps showing it while a drag
    // that starts elsewhere selects across it, so the text does not jump under the pointer.
    const revealed='Intro words here.\n\n$$\nx^2 + y^2\n$$\n\nAfter words here.';
    await setup(revealed);window.margin.setSelection(revealed.indexOf('x^2'));await pause();
    const sourceShown=()=>!document.querySelector('.block-preview')&&[...document.querySelectorAll('.cm-line')].some(line=>line.textContent==='x^2 + y^2');
    const shownBefore=sourceShown();
    start=point('After','start');mouse(start);await pause();
    const shownAtPress=sourceShown();
    const target=point('Intro','start');
    document.dispatchEvent(new MouseEvent('mousemove',{button:0,buttons:1,clientX:target.x,clientY:target.y,bubbles:true}));await pause();
    const shownDuring=sourceShown();
    mouse(target,'mouseup');await pause();await pause();
    const dragged=window.margin.selectionState();
    check('A revealed element keeps its source while a drag from outside selects across it',shownBefore&&shownAtPress&&shownDuring&&sourceShown(),{shownBefore,shownAtPress,shownDuring,after:sourceShown()});
    check('That drag selects from where it started to the pointer',dragged.anchor===revealed.indexOf('After')&&dragged.head===revealed.indexOf('Intro'),{dragged,expected:[revealed.indexOf('After'),revealed.indexOf('Intro')]});
    // One press on a rendered table cell, dragged, selects within that cell.
    const dragTable='| Name | Note |\n| --- | --- |\n| one | alpha beta gamma |';
    await setup(dragTable);
    start=point('beta','start');mouse(start);await pause();
    const dragTo=point('gamma','end');
    document.dispatchEvent(new MouseEvent('mousemove',{button:0,buttons:1,clientX:dragTo.x+1,clientY:dragTo.y,bubbles:true}));await pause();
    mouse(dragTo,'mouseup');await pause();
    check('Dragging from a rendered table cell selects text in one press',getSelection().toString()==='beta gamma'&&document.activeElement?.closest('td')?.textContent==='alpha beta gamma',{selected:getSelection().toString()});
    await setup(dragTable);
    start=point('beta','start');mouse(start);await pause();
    document.dispatchEvent(new MouseEvent('mousemove',{button:0,buttons:1,clientX:start.x,clientY:start.y+200,bubbles:true}));await pause();
    mouse({...start,y:start.y+200},'mouseup');await pause();
    check('Dragging below a table cell selects to the end of the cell',getSelection().toString()==='beta gamma',{selected:getSelection().toString()});
    // A line never wraps between a formula and the space after it: pre-wrap would
    // keep that space at the start of the next row, like an indent.
    const formulas='Weights are read along the rows in the $\\alpha$ table and down the columns in the $\\Psi$ table, so the entry from item i to item j is $\\alpha_{ji}$, but $\\Psi_{ij}$. The shifted difference $\\theta^*_i-\\theta^*_j$ (modulo $2\\pi$) is comparable with $\\Psi_{ij}$ in the same cell.';
    await setup(formulas+'\n\nEnd.');window.margin.setSelection(window.margin.getText().length);await pause();
    const column=document.querySelector('.cm-content'),indented=[];
    for(let w=200;w<=800;w+=6){
      column.style.width=column.style.maxWidth=w+'px';await pause();
      const row=column.querySelector('.cm-line'),left=row.getBoundingClientRect().left;
      for(const math of row.querySelectorAll('.md-math')){
        const walker=document.createTreeWalker(row,NodeFilter.SHOW_TEXT);let next=null,t;
        while(t=walker.nextNode())if(!math.contains(t)&&(math.compareDocumentPosition(t)&Node.DOCUMENT_POSITION_FOLLOWING)&&t.data.length){next=t;break;}
        if(!next||!next.data.startsWith(' '))continue;
        const range=document.createRange();range.setStart(next,0);range.setEnd(next,1);
        const space=range.getBoundingClientRect();
        if(space.top>math.getBoundingClientRect().top+4&&space.left-left<3)indented.push({w,math:math.textContent.slice(0,6)});
      }
    }
    column.style.width=column.style.maxWidth='';
    check('A formula and the space after it wrap together, so no row starts with a space',!indented.length,{indented:indented.slice(0,5),count:indented.length});
    // Tables and diagrams scroll only sideways. Content a pixel taller than its
    // box would otherwise take the wheel and stop the page from scrolling.
    await setup('| Name | Value |\n| --- | --- |\n| alpha | $x^2$ |\n| a longer cell that wraps onto a second row when the column is narrow, a longer cell that wraps | 3 |\n\n```mermaid\ngraph TD; A-->B; B-->C\n```\n\nEnd.');
    document.querySelector('.table-widget').enterCell(1,0);
    for(let i=0;i<10&&!document.querySelector('.diagram svg');i++)await pause();
    const vertical=[...document.querySelectorAll('.table-widget, .diagram')].map(box=>{box.scrollTop=10;const moved=box.scrollTop;box.scrollTop=0;return {box:box.className,moved,overflowY:getComputedStyle(box).overflowY,overflow:box.scrollHeight-box.clientHeight};});
    check('Tables and diagrams never scroll vertically, even while a cell is edited',vertical.length===2&&vertical.every(v=>v.moved===0&&v.overflowY==='hidden')&&document.activeElement?.isContentEditable,{vertical});
    // Over a table wider than the page, vertical scrolling moves the page and
    // sideways scrolling the table, even while a cell is edited.
    const paragraphs=Array.from({length:40},(_,i)=>'Paragraph '+i+' with some words.').join('\n\n');
    await setup(paragraphs+'\n\n| Name | Setting | Value |\n| --- | --- | --- |\n| alpha | `layout.preferred_column_width=a_long_setting_value_that_makes_this_table_wider_than_the_page` | 1 |\n\n| Short | Table |\n| --- | --- |\n| a | b |\n\n'+paragraphs);
    scroller.scrollTop=0;
    for(let i=0;i<80&&document.querySelectorAll('.table-widget').length<2;i++){scroller.scrollTop+=150;await pause();}
    const [wide,narrow]=document.querySelectorAll('.table-widget');
    wide.scrollIntoView({block:'center'});await pause();
    wide.enterCell(1,0);await pause();
    const cell=document.activeElement;
    const wheel=(target,deltaX,deltaY)=>{const event=new WheelEvent('wheel',{deltaX,deltaY,deltaMode:0,bubbles:true,cancelable:true});target.dispatchEvent(event);return event.defaultPrevented;};
    const rest=()=>new Promise(resolve=>setTimeout(resolve,300));
    const outside=document.querySelector('.cm-line');
    const top0=scroller.scrollTop,left0=wide.scrollLeft;
    // A slightly diagonal swipe down: the page moves, the table holds still, and
    // the swipe is followed after the pointer leaves the table.
    const downTaken=[wheel(cell,3,40),wheel(cell,-2,40),wheel(cell,3,40),wheel(outside,0,40)];
    const afterDown={top:scroller.scrollTop-top0,left:wide.scrollLeft-left0};
    await rest();
    const sideTaken=[wheel(cell,60,2),wheel(cell,20,-3)];
    const afterSide={top:scroller.scrollTop-top0,left:wide.scrollLeft-left0};
    await rest();
    const laterTaken=wheel(outside,0,40),narrowTaken=wheel(narrow.querySelector('td'),0,120);
    check('Over a wide table, a swipe is locked to its direction: vertical moves the page, sideways the table, while a cell is edited',
      wide.scrollWidth>wide.clientWidth&&downTaken.every(Boolean)&&afterDown.top===160&&afterDown.left===0&&sideTaken.every(Boolean)&&afterSide.top===160&&afterSide.left===80&&!laterTaken&&!narrowTaken&&document.activeElement===cell,
      {afterDown,afterSide,downTaken,sideTaken,laterTaken,narrowTaken,wide:[wide.scrollWidth,wide.clientWidth],editing:document.activeElement===cell});
    cell.blur();scroller.scrollTop=0;await pause();
    window.selectionResult=results;
  };
})();
