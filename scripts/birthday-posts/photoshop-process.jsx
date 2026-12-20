#target photoshop
/**
 * Photoshop side of the 8th EC birthday post generator.
 *
 * Driven by generate-birthday-posts.mjs. Reads a manifest from
 * BIRTHDAY_MANIFEST_PATH, edits a throw-away copy of
 * 8th EC Birthday Template.psd for each member, and exports 1000 x 1000 PNGs.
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
  var __mf = new File(BIRTHDAY_MANIFEST_PATH);
  __mf.encoding = 'UTF-8';
  __mf.open('r');
  var __txt = __mf.read();
  __mf.close();
  var __cfg = eval('(' + __txt + ')');

  __logLine('CONFIG jobs=' + __cfg.jobs.length + ' psd=' + __cfg.templatePsd);
  __doc = app.open(new File(__cfg.templatePsd));
  __logLine('Opened ' + __doc.name + ' ' + __doc.width.as('px') + 'x' + __doc.height.as('px'));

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
  function boundsOf(layer) {
    var b = layer.bounds;
    return [b[0].as('px'), b[1].as('px'), b[2].as('px'), b[3].as('px')];
  }
  function widthOf(layer) {
    var b = boundsOf(layer);
    return b[2] - b[0];
  }
  function makeDir(path) {
    var f = new Folder(path);
    if (!f.exists) f.create();
  }

  // Stable layer IDs in 8th EC Birthday Template.psd.
  var titleLayer = findById(__doc, 126); // role + department (2 lines)
  var nameLayer = findById(__doc, 125); // name on the white strip
  var oldPhoto = findById(__doc, 127); // sample photo smart object
  var clipLayer = findById(__doc, 38); // rotated rounded-rectangle photo window

  if (!titleLayer || !nameLayer || !oldPhoto || !clipLayer) {
    throw new Error('Expected layers were not found in the PSD. Is it 8th EC Birthday Template.psd?');
  }

  // Remove the template's sample photo. Each job inserts its own photo.
  oldPhoto.remove();

  // The text layers use transformed sizes, so calibrate once and scale
  // relative to the original layout (same approach as the ID card generator).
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

  var calTitle = calibrate(titleLayer);
  var calName = calibrate(nameLayer);

  // Layout limits measured from the template.
  var MAX_TITLE_W = 400; // right edge x <= 974
  var MAX_NAME_W = 390; // keeps the name inside the white strip
  var NAME_CENTER_X = 320; // visual centre of the white name strip

  // Photo window in the 1000x1000 canvas. The PSD's clip shape bounds are
  // (97, 267) to (517, 713). The prepared photo is 2x for a crisp result.
  var PHOTO_X = 97;
  var PHOTO_Y = 267;
  var PHOTO_W = 420;
  var PHOTO_H = 446;

  var currentPhoto = null;
  for (var j = 0; j < __cfg.jobs.length; j++) {
    var job = __cfg.jobs[j];
    __logLine('JOB ' + (j + 1) + '/' + __cfg.jobs.length + ' ' + job.id);

    // Role + department, on two lines like the template.
    setScale(titleLayer, calTitle, 1);
    titleLayer.textItem.contents = job.role + (job.department ? '\r' + job.department : '');
    var tw = widthOf(titleLayer);
    if (tw > MAX_TITLE_W) {
      setScale(titleLayer, calTitle, MAX_TITLE_W / tw);
    }

    // Name on the white strip, shrunk to fit and re-centred.
    setScale(nameLayer, calName, 1);
    nameLayer.textItem.contents = job.nameUpper;
    var nw = widthOf(nameLayer);
    if (nw > MAX_NAME_W) {
      setScale(nameLayer, calName, MAX_NAME_W / nw);
    }
    var nb = boundsOf(nameLayer);
    var dx = NAME_CENTER_X - (nb[0] + nb[2]) / 2;
    nameLayer.translate(UnitValue(dx, 'px'), UnitValue(0, 'px'));

    // Insert the prepared member photo, clipped to the PSD's photo shape.
    if (currentPhoto) {
      currentPhoto.remove();
      currentPhoto = null;
    }
    var pd = app.open(new File(job.photo));
    var pl = pd.activeLayer.duplicate(__doc, ElementPlacement.PLACEATBEGINNING);
    pd.close(SaveOptions.DONOTSAVECHANGES);
    app.activeDocument = __doc;
    pl.name = 'Birthday Photo';
    pl.move(clipLayer, ElementPlacement.PLACEBEFORE);
    var pb = boundsOf(pl);
    var pw = pb[2] - pb[0];
    var ph = pb[3] - pb[1];
    if (Math.abs(pw - PHOTO_W) > 0.5 || Math.abs(ph - PHOTO_H) > 0.5) {
      pl.resize((PHOTO_W / pw) * 100, (PHOTO_H / ph) * 100, AnchorPosition.MIDDLECENTER);
      pb = boundsOf(pl);
    }
    pl.translate(UnitValue(PHOTO_X - pb[0], 'px'), UnitValue(PHOTO_Y - pb[1], 'px'));
    pl.grouped = true;
    currentPhoto = pl;

    // Export a flattened PNG copy; the working document stays editable.
    makeDir(job.dir);
    var png = new PNGSaveOptions();
    png.compression = 6;
    png.interlaced = false;
    __doc.saveAs(new File(job.out), png, true, Extension.LOWERCASE);
    __logLine(
      'Saved ' + job.out +
        ' | title=' + boundsOf(titleLayer).join(',') +
        ' name=' + boundsOf(nameLayer).join(',') +
        ' photo=' + boundsOf(pl).join(',')
    );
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
    var lf = new File(BIRTHDAY_LOG_PATH);
    lf.encoding = 'UTF-8';
    lf.open('w');
    lf.write(__log.join('\n'));
    lf.close();
  } catch (ignoreLog) {}
}
__log.join('\n');
