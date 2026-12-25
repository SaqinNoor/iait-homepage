#target illustrator
/**
 * Illustrator side of the 7th EC crest generator.
 *
 * Driven by generate-crests.mjs. For each member it opens a throw-away copy
 * of Crest.ai, replaces the editable name / role / department lines, resizes
 * the red highlight bar behind the name, converts ALL text in the document to
 * outlines, saves a native Illustrator (.ai) file, and exports a small PNG
 * thumbnail of the outlined artboard for the preview sheet. The source .ai is
 * never edited or saved.
 */
(function () {
  var log = [];
  function L(s) { log.push(s); }
  var oldUI = app.userInteractionLevel;

  function prepare(doc) {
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

    var templateNameBounds = nameTF.geometricBounds;
    return {
      nameTF: nameTF,
      roleTF: roleTF,
      deptTF: deptTF,
      baseNameSize: nameTF.textRange.characterAttributes.size,
      baseRoleSize: roleTF.textRange.characterAttributes.size,
      baseDeptSize: deptTF.textRange.characterAttributes.size,
      bar: bar,
      barTop: barBounds[1],
      barBottom: barBounds[3],
      barMidX: (barBounds[0] + barBounds[2]) / 2,
      barMidY: (barBounds[1] + barBounds[3]) / 2,
      // Keep the template's relationship between the text ink and the bar.
      padLeft: templateNameBounds[0] - barBounds[0],
      padRight: barBounds[2] - templateNameBounds[2],
    };
  }

  try {
    app.userInteractionLevel = UserInteractionLevel.DONTDISPLAYALERTS;

    var mf = new File(CREST_MANIFEST_PATH);
    mf.encoding = 'UTF-8';
    mf.open('r');
    var cfg = eval('(' + mf.read() + ')');
    mf.close();

    var templateFile = new File(cfg.templateAi);
    L('Template ' + cfg.templateAi);

    var aiOpts = new IllustratorSaveOptions();
    aiOpts.pdfCompatible = true;
    aiOpts.compressed = true;
    aiOpts.embedICCProfile = true;
    aiOpts.embedLinkedFiles = true;

    var thumbPng = new ExportOptionsPNG24();
    thumbPng.antiAliasing = true;
    thumbPng.transparency = true;
    thumbPng.artBoardClipping = true;
    thumbPng.horizontalScale = cfg.thumbScale;
    thumbPng.verticalScale = cfg.thumbScale;

    var doc = null;
    for (var j = 0; j < cfg.jobs.length; j++) {
      var job = cfg.jobs[j];
      L('JOB ' + (j + 1) + '/' + cfg.jobs.length + ' ' + job.index + ' ' + job.name);

      // Fresh copy of the template for every crest so the text stays live
      // until the final outline step.
      doc = app.open(templateFile);
      var t = prepare(doc);

      t.nameTF.contents = job.name;
      t.roleTF.contents = job.role;
      t.deptTF.contents = job.department || '';
      t.nameTF.textRange.characterAttributes.size = t.baseNameSize;
      t.roleTF.textRange.characterAttributes.size = t.baseRoleSize;
      if (job.department) t.deptTF.textRange.characterAttributes.size = t.baseDeptSize;

      function fitLine(frame, baseSize, maxWidth) {
        // Empty point-text (department line for President / General Secretary)
        // throws if characterAttributes are read, so short-circuit.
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

      var nf = fitLine(t.nameTF, t.baseNameSize, cfg.maxNameWidth);
      var rf = fitLine(t.roleTF, t.baseRoleSize, cfg.maxRoleWidth);
      var df = fitLine(t.deptTF, t.baseDeptSize, cfg.maxDeptWidth);

      // Match the highlight bar to the new name width.
      var left = nf.bounds[0] - t.padLeft;
      var right = nf.bounds[2] + t.padRight;
      for (var q = 0; q < t.bar.pathPoints.length; q++) {
        var pt = t.bar.pathPoints[q];
        var a = pt.anchor;
        var nx = a[0] > t.barMidX ? right : left;
        var ny = a[1] > t.barMidY ? t.barTop : t.barBottom;
        pt.anchor = [nx, ny];
        pt.leftDirection = [nx, ny];
        pt.rightDirection = [nx, ny];
      }

      L('  name size=' + nf.size.toFixed(3) + ' width=' + nf.width.toFixed(2) + ' bar=' + left.toFixed(2) + '..' + right.toFixed(2));
      L('  role="' + job.role + '" width=' + rf.width.toFixed(2) + ' size=' + rf.size.toFixed(3));
      L('  dept="' + (job.department || '') + '" width=' + df.width.toFixed(2) + ' size=' + df.size.toFixed(3));

      // Convert every text frame (name, role, department and all static lines)
      // to outlines before saving the deliverable.
      for (var x = doc.textFrames.length - 1; x >= 0; x--) {
        doc.textFrames[x].createOutline();
      }
      if (doc.textFrames.length !== 0) {
        throw new Error('Text-to-outline conversion failed for ' + job.index + ' ' + job.name + ' (' + doc.textFrames.length + ' text frame(s) left).');
      }
      L('  outlined: textFrames=0');

      // Native AI, PDF-compatible, with linked artwork embedded so the file
      // is self-contained.
      doc.saveAs(new File(job.outPath), aiOpts);
      L('  saved ' + job.outPath);

      // Small transparent PNG only for the preview contact sheet; not delivered.
      doc.exportFile(new File(job.thumbOut), ExportType.PNG24, thumbPng);
      L('  thumb ' + job.thumbOut);

      doc.close(SaveOptions.DONOTSAVECHANGES);
      doc = null;
    }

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
