#target photoshop
/**
 * Photoshop side of the 8th EC ID card generator.
 *
 * Driven by generate-id-cards.mjs. Reads a manifest from
 * ID_CARD_MANIFEST_PATH, edits a throw-away copy of 8th EC ID v2.psd for
 * each member, and exports the front and (once) the back at 3713 x 5333 px.
 * The source PSD is never saved or overwritten.
 */
app.displayDialogs = DialogModes.NO;
var __oldRuler = app.preferences.rulerUnits;
app.preferences.rulerUnits = Units.PIXELS;
var __log = [];
var __doc = null;

function __logLine(s) {
  __log.push(s);
}

try {
  var __mf = new File(ID_CARD_MANIFEST_PATH);
  __mf.encoding = 'UTF-8';
  __mf.open('r');
  var __txt = __mf.read();
  __mf.close();
  var __cfg = eval('(' + __txt + ')');

  __logLine('CONFIG jobs=' + __cfg.jobs.length + ' psd=' + __cfg.templatePsd);

  __doc = app.open(new File(__cfg.templatePsd));
  __logLine('Opened ' + __doc.name + ' ' + __doc.width.as('px') + 'x' + __doc.height.as('px'));

  // Canvas layout in 8th EC ID v2.psd: front on the left, back on the right,
  // with a transparent gutter between them.
  var FRONT_X0 = 0;
  var FRONT_X1 = 3713;
  var BACK_X0 = 4033;
  var BACK_X1 = 7746;
  var CARD_H = 5333;

  // Front layout constants (measured from the PSD).
  var CARD_CENTER_X = 1856.5;
  var PHOTO_W = 1444;
  var PHOTO_H = 1867;
  var PHOTO_X = 1133;
  var PHOTO_Y = 1620;

  var MAX_TITLE_W = 2860;
  var MAX_DEPT_W = 2820;
  var MAX_NAME_W = 2760;
  var MAX_CONTACT_W = 1636; // keeps contact text ending before x = 3360

  function findById(container, id) {
    for (var i = 0; i < container.layers.length; i++) {
      var l = container.layers[i];
      if (l.id === id) return l;
      if (l.typename === 'LayerSet') {
        var r = findById(l, id);
        if (r) return r;
      }
    }
    return null;
  }

  function bounds(l) {
    var b = l.bounds;
    return [b[0].as('px'), b[1].as('px'), b[2].as('px'), b[3].as('px')];
  }
  function width(l) {
    var b = bounds(l);
    return b[2] - b[0];
  }
  function centerX(l) {
    var b = bounds(l);
    return (b[0] + b[2]) / 2;
  }

  function makeDir(path) {
    var f = new Folder(path);
    if (!f.exists) f.create();
  }

  function savePngCopy(d, cropRect, outPath) {
    var tmp = d.duplicate('export-tmp', true);
    if (cropRect) {
      tmp.crop([
        UnitValue(cropRect[0], 'px'),
        UnitValue(cropRect[1], 'px'),
        UnitValue(cropRect[2], 'px'),
        UnitValue(cropRect[3], 'px'),
      ]);
    }
    var png = new PNGSaveOptions();
    png.compression = 6;
    png.interlaced = false;
    tmp.saveAs(new File(outPath), png, true, Extension.LOWERCASE);
    tmp.close(SaveOptions.DONOTSAVECHANGES);
    app.activeDocument = d;
  }

  // Static back side: export once from the untouched template.
  savePngCopy(__doc, [BACK_X0, 0, BACK_X1, CARD_H], __cfg.backOut);
  __logLine('Back exported: ' + __cfg.backOut);

  // Locate the editable layers by their stable PSD layer IDs.
  var titleLayer = findById(__doc, 42); // "VICE PRESIDENT"
  var deptLayer = findById(__doc, 64); // "digital media & graphics"
  var nameLayer = findById(__doc, 239); // large name above the logo block
  var phoneLayer = findById(__doc, 69); // "+880 1720-902012"
  var fbLayer = findById(__doc, 73); // "A.K.M. SAQIN NOOR"
  var emailLayer = findById(__doc, 75); // "contact@saqin.is-a.dev"
  var titleBar = findById(__doc, 82); // gradient underline behind title
  var nameBar = findById(__doc, 240); // gradient underline behind name
  var shape11 = findById(__doc, 235); // octagon base/mask for the photo
  var oldPhoto = findById(__doc, 236); // Saqin's sample smart object

  if (
    !titleLayer ||
    !deptLayer ||
    !nameLayer ||
    !phoneLayer ||
    !fbLayer ||
    !emailLayer ||
    !titleBar ||
    !nameBar ||
    !shape11 ||
    !oldPhoto
  ) {
    throw new Error('Expected layers were not found in the PSD. Is it 8th EC ID v2.psd?');
  }

  // Remove Saqin's sample photo from the working copy. Each job inserts its
  // own prepared photo, clipped to the same octagon shape.
  oldPhoto.remove();

  // Photoshop's TextItem.size setter does not map linearly to rendered size on
  // these transformed text layers (and the factor differs per layer). Calibrate
  // each layer once, then set sizes relative to the original 6.72 pt layout.
  function calibrate(layer) {
    var orig = layer.textItem.size.as('pt');
    layer.textItem.size = UnitValue(orig * 2, 'pt');
    var reported = layer.textItem.size.as('pt');
    var k = reported / (orig * 2);
    layer.textItem.size = UnitValue(orig / k, 'pt');
    return { orig: orig, k: k };
  }
  function setScale(layer, cal, factor) {
    layer.textItem.size = UnitValue((cal.orig * factor) / cal.k, 'pt');
  }

  var cal = [
    calibrate(titleLayer),
    calibrate(deptLayer),
    calibrate(nameLayer),
    calibrate(phoneLayer),
    calibrate(fbLayer),
    calibrate(emailLayer),
  ];

  function setCentered(layer, text, maxW, calInfo) {
    setScale(layer, calInfo, 1);
    layer.textItem.contents = text;
    var w = width(layer);
    if (w > maxW) {
      setScale(layer, calInfo, maxW / w);
      w = width(layer);
    }
    var dx = CARD_CENTER_X - centerX(layer);
    layer.translate(UnitValue(dx, 'px'), UnitValue(0, 'px'));
    return width(layer);
  }

  function setLeft(layer, text, maxW, calInfo) {
    setScale(layer, calInfo, 1);
    layer.textItem.contents = text;
    var w = width(layer);
    if (w > maxW) {
      setScale(layer, calInfo, maxW / w);
      w = width(layer);
    }
    return w;
  }

  function setBarWidth(bar, targetW) {
    var cur = width(bar);
    // Resize horizontally around the bar's centre; height/vertical position
    // stay exactly as designed.
    bar.resize((targetW / cur) * 100, 100, AnchorPosition.MIDDLECENTER);
  }

  var currentPhoto = null;
  for (var j = 0; j < __cfg.jobs.length; j++) {
    var job = __cfg.jobs[j];
    __logLine('JOB ' + (j + 1) + '/' + __cfg.jobs.length + ' ' + job.id);

    // Heading + gradient underline
    var tw = setCentered(titleLayer, job.title, MAX_TITLE_W, cal[0]);
    setBarWidth(titleBar, tw + 4);

    // Department line. President / General Secretary have no department, so
    // the line is hidden for them.
    if (job.dept) {
      deptLayer.visible = true;
      setCentered(deptLayer, job.dept, MAX_DEPT_W, cal[1]);
    } else {
      deptLayer.visible = false;
    }

    // Name + gradient underline (bar has 90 px padding on each side in the PSD)
    var nw = setCentered(nameLayer, job.nameUpper, MAX_NAME_W, cal[2]);
    setBarWidth(nameBar, nw + 181);

    // Contact rows, left-aligned beneath the phone / Facebook / mail icons
    setLeft(phoneLayer, job.phone, MAX_CONTACT_W, cal[3]);
    setLeft(fbLayer, job.fbText, MAX_CONTACT_W, cal[4]);
    setLeft(emailLayer, job.email, MAX_CONTACT_W, cal[5]);

    // Photo: insert the prepared 1444 x 1867 crop over Shape 11 and clip it.
    if (currentPhoto) {
      currentPhoto.remove();
      currentPhoto = null;
    }
    var pd = app.open(new File(job.photo));
    var pl = pd.activeLayer.duplicate(__doc, ElementPlacement.PLACEATBEGINNING);
    pd.close(SaveOptions.DONOTSAVECHANGES);
    app.activeDocument = __doc;
    pl.name = 'Member Photo';
    pl.move(shape11, ElementPlacement.PLACEBEFORE);
    var pb = bounds(pl);
    var pw = pb[2] - pb[0];
    var ph = pb[3] - pb[1];
    if (Math.abs(pw - PHOTO_W) > 0.5 || Math.abs(ph - PHOTO_H) > 0.5) {
      pl.resize((PHOTO_W / pw) * 100, (PHOTO_H / ph) * 100, AnchorPosition.MIDDLECENTER);
      pb = bounds(pl);
    }
    pl.translate(UnitValue(PHOTO_X - pb[0], 'px'), UnitValue(PHOTO_Y - pb[1], 'px'));
    pl.grouped = true;
    currentPhoto = pl;

    // Export the front card crop.
    makeDir(job.dir);
    savePngCopy(__doc, [FRONT_X0, 0, FRONT_X1, CARD_H], job.frontOut);
    __logLine('Saved ' + job.frontOut);
  }

  __doc.close(SaveOptions.DONOTSAVECHANGES);
  __doc = null;
  __logLine('DONE');
} catch (e) {
  __logLine('ERROR ' + e + ' line=' + e.line);
  throw e;
} finally {
  try {
    if (__doc) __doc.close(SaveOptions.DONOTSAVECHANGES);
  } catch (ignoreClose) {}
  app.preferences.rulerUnits = __oldRuler;
  try {
    var lf = new File(ID_CARD_LOG_PATH);
    lf.encoding = 'UTF-8';
    lf.open('w');
    lf.write(__log.join('\n'));
    lf.close();
  } catch (ignoreLog) {}
}
__log.join('\n');
