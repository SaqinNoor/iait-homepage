#target illustrator
/**
 * Illustrator side of the 7th EC crest generator.
 *
 * Driven by generate-crests.mjs. Opens a throw-away copy of Crest.ai,
 * replaces the editable name / role / department lines for each member,
 * resizes the red highlight bar behind the name to match, and exports a PNG
 * of the artboard. The source .ai is never saved or overwritten.
 */
(function () {
  var log = [];
  function L(s) { log.push(s); }
  var oldUI = app.userInteractionLevel;

  try {
    app.userInteractionLevel = UserInteractionLevel.DONTDISPLAYALERTS;

    var mf = new File(CREST_MANIFEST_PATH);
    mf.encoding = 'UTF-8';
    mf.open('r');
    var cfg = eval('(' + mf.read() + ')');
    mf.close();

    var doc = app.open(new File(cfg.templateAi));
    L('Opened ' + doc.name + ' ' + doc.width + 'x' + doc.height + ' textFrames=' + doc.textFrames.length);

    // Locate the editable template lines by their sample content.
    var nameTF = null, roleTF = null, deptTF = null;
    for (var i = 0; i < doc.textFrames.length; i++) {
      var tf = doc.textFrames[i];
      var c = String(tf.contents);
      if (c === 'TABASSUM SULTANA SAMIA') nameTF = tf;
      else if (c === 'VICE PRESIDENT') roleTF = tf;
      else if (c.indexOf('DIGITAL MEDIA') === 0) deptTF = tf;
    }
    if (!nameTF || !roleTF || !deptTF) {
      throw new Error('Expected name / role / department text frames were not found in the template.');
    }

    var baseNameSize = nameTF.textRange.characterAttributes.size;
    var baseRoleSize = roleTF.textRange.characterAttributes.size;
    var baseDeptSize = deptTF.textRange.characterAttributes.size;
    var templateNameBounds = nameTF.geometricBounds;

    // Locate the red highlight bar behind the name (4-corner filled path).
    var bar = null, barBounds = null;
    for (var p = 0; p < doc.pathItems.length; p++) {
      var item = doc.pathItems[p];
      if (!item.filled || !item.closed || item.pathPoints.length !== 4) continue;
      var b = item.geometricBounds;
      var w = b[2] - b[0], h = b[1] - b[3];
      if (w > 80 && w < 420 && h > 5 && h < 18 && b[1] < -385 && b[3] > -415) {
        bar = item;
        barBounds = b;
        break;
      }
    }
    if (!bar) throw new Error('Name highlight bar was not found in the template.');

    var barTop = barBounds[1];
    var barBottom = barBounds[3];
    var barMidY = (barTop + barBottom) / 2;
    var barMidX = (barBounds[0] + barBounds[2]) / 2;
    // Keep the template's relationship between the text ink and the bar.
    var padLeft = templateNameBounds[0] - barBounds[0];
    var padRight = barBounds[2] - templateNameBounds[2];

    var png = new ExportOptionsPNG24();
    png.antiAliasing = true;
    png.transparency = true;
    png.artBoardClipping = true;
    png.horizontalScale = cfg.exportScaleH;
    png.verticalScale = cfg.exportScaleV;

    for (var j = 0; j < cfg.jobs.length; j++) {
      var job = cfg.jobs[j];
      L('JOB ' + (j + 1) + '/' + cfg.jobs.length + ' ' + job.index + ' ' + job.name);

      nameTF.contents = job.name;
      roleTF.contents = job.role;
      deptTF.contents = job.department || '';
      nameTF.textRange.characterAttributes.size = baseNameSize;
      roleTF.textRange.characterAttributes.size = baseRoleSize;
      if (job.department) deptTF.textRange.characterAttributes.size = baseDeptSize;

      function fitLine(frame, baseSize, maxWidth) {
        // Empty point-text (e.g. department line for President/General
        // Secretary) throws if characterAttributes are read, so short-circuit.
        if (String(frame.contents).length === 0) {
          return { bounds: [0, 0, 0, 0], width: 0, size: 0 };
        }
        var bb = frame.geometricBounds;
        var ww = bb[2] - bb[0];
        if (ww > maxWidth) {
          frame.textRange.characterAttributes.size = baseSize * (maxWidth / ww);
          bb = frame.geometricBounds;
          ww = bb[2] - bb[0];
        }
        return { bounds: bb, width: ww, size: frame.textRange.characterAttributes.size };
      }

      var nf = fitLine(nameTF, baseNameSize, cfg.maxNameWidth);
      var rf = fitLine(roleTF, baseRoleSize, cfg.maxRoleWidth);
      var df = fitLine(deptTF, baseDeptSize, cfg.maxDeptWidth);

      // Match the highlight bar to the new name width.
      var left = nf.bounds[0] - padLeft;
      var right = nf.bounds[2] + padRight;
      for (var q = 0; q < bar.pathPoints.length; q++) {
        var pt = bar.pathPoints[q];
        var a = pt.anchor;
        var nx = a[0] > barMidX ? right : left;
        var ny = a[1] > barMidY ? barTop : barBottom;
        pt.anchor = [nx, ny];
        pt.leftDirection = [nx, ny];
        pt.rightDirection = [nx, ny];
      }

      L('  name size=' + nf.size.toFixed(3) + ' width=' + nf.width.toFixed(2) + ' bar=' + left.toFixed(2) + '..' + right.toFixed(2));
      L('  role="' + job.role + '" width=' + rf.width.toFixed(2) + ' size=' + rf.size.toFixed(3));
      L('  dept="' + (job.department || '') + '" width=' + df.width.toFixed(2) + ' size=' + df.size.toFixed(3));

      doc.exportFile(new File(job.rawOut), ExportType.PNG24, png);
      L('  exported ' + job.rawOut);
    }

    doc.close(SaveOptions.DONOTSAVECHANGES);
    L('DONE');
  } catch (e) {
    L('ERROR ' + e + ' line=' + e.line);
    try { if (doc) doc.close(SaveOptions.DONOTSAVECHANGES); } catch (ignore) {}
    throw e;
  } finally {
    app.userInteractionLevel = oldUI;
    var lf = new File(CREST_LOG_PATH);
    lf.encoding = 'UTF-8';
    lf.open('w');
    lf.write(log.join('\n'));
    lf.close();
  }
})();
