//! The same letters in any case, for a search and for telling whether an address is already on file.
//! Rust counterpart of `String(s).normalize('NFKC').toLowerCase()`, which the original uses.
//!
//! Rust's standard library has no Unicode normalization. This covers the Latin, Greek and Cyrillic
//! letters with their marks, joined or apart, and the wide, raised and joined forms of Latin letters,
//! digits and signs. A letter of another script is compared as it is written.

/// For each mark, every letter it joins, followed by the letter they make.
const JOINED: &[(char, &str)] = &[
    ('\u{300}', "AÀEÈIÌOÒUÙaàeèiìoòuùÜǛüǜNǸnǹЕЀИЍеѐиѝĒḔēḕŌṐōṑWẀwẁÂẦâầĂẰăằÊỀêềÔỒôồƠỜơờƯỪưừYỲyỳ"),
    ('\u{301}', "AÁEÉIÍOÓUÚYÝaáeéiíoóuúyýCĆcćLĹlĺNŃnńRŔrŕSŚsśZŹzźÜǗüǘGǴgǵÅǺåǻÆǼæǽØǾøǿ¨΅ΑΆΕΈΗΉΙΊΟΌΥΎΩΏϊΐαάεέηήιίϋΰοόυύωώϒϓГЃКЌгѓкќÇḈçḉĒḖēḗÏḮïḯKḰkḱMḾmḿÕṌõṍŌṒōṓPṔpṕŨṸũṹWẂwẃÂẤâấĂẮăắÊẾêếÔỐôốƠỚơớƯỨưứ"),
    ('\u{302}', "AÂEÊIÎOÔUÛaâeêiîoôuûCĈcĉGĜgĝHĤhĥJĴjĵSŜsŝWŴwŵYŶyŷZẐzẑẠẬạậẸỆẹệỌỘọộ"),
    ('\u{303}', "AÃNÑOÕaãnñoõIĨiĩUŨuũVṼvṽÂẪâẫĂẴăẵEẼeẽÊỄêễÔỖôỗƠỠơỡƯỮưữYỸyỹ"),
    ('\u{304}', "AĀaāEĒeēIĪiīOŌoōUŪuūÜǕüǖÄǞäǟȦǠȧǡÆǢæǣǪǬǫǭÖȪöȫÕȬõȭȮȰȯȱYȲyȳИӢиӣУӮуӯGḠgḡḶḸḷḹṚṜṛṝ"),
    ('\u{306}', "AĂaăEĔeĕGĞgğIĬiĭOŎoŏUŬuŭУЎИЙийуўЖӁжӂАӐаӑЕӖеӗȨḜȩḝẠẶạặ"),
    ('\u{307}', "CĊcċEĖeėGĠgġIİZŻzżAȦaȧOȮoȯBḂbḃDḊdḋFḞfḟHḢhḣMṀmṁNṄnṅPṖpṗRṘrṙSṠsṡŚṤśṥŠṦšṧṢṨṣṩTṪtṫWẆwẇXẊxẋYẎyẏſẛ"),
    ('\u{308}', "AÄEËIÏOÖUÜaäeëiïoöuüyÿYŸΙΪΥΫιϊυϋϒϔЕЁІЇеёіїАӒаӓӘӚәӛЖӜжӝЗӞзӟИӤиӥОӦоӧӨӪөӫЭӬэӭУӰуӱЧӴчӵЫӸыӹHḦhḧÕṎõṏŪṺūṻWẄwẅXẌxẍtẗ"),
    ('\u{309}', "AẢaảÂẨâẩĂẲăẳEẺeẻÊỂêểIỈiỉOỎoỏÔỔôổƠỞơởUỦuủƯỬưửYỶyỷ"),
    ('\u{30a}', "AÅaåUŮuůwẘyẙ"),
    ('\u{30b}', "OŐoőUŰuűУӲуӳ"),
    ('\u{30c}', "CČcčDĎdďEĚeěLĽlľNŇnňRŘrřSŠsšTŤtťZŽzžAǍaǎIǏiǐOǑoǒUǓuǔÜǙüǚGǦgǧKǨkǩƷǮʒǯjǰHȞhȟ"),
    ('\u{30f}', "AȀaȁEȄeȅIȈiȉOȌoȍRȐrȑUȔuȕѴѶѵѷ"),
    ('\u{311}', "AȂaȃEȆeȇIȊiȋOȎoȏRȒrȓUȖuȗ"),
    ('\u{31b}', "OƠoơUƯuư"),
    ('\u{323}', "BḄbḅDḌdḍHḤhḥKḲkḳLḶlḷMṂmṃNṆnṇRṚrṛSṢsṣTṬtṭVṾvṿWẈwẉZẒzẓAẠaạEẸeẹIỊiịOỌoọƠỢơợUỤuụƯỰưựYỴyỵ"),
    ('\u{324}', "UṲuṳ"),
    ('\u{325}', "AḀaḁ"),
    ('\u{326}', "SȘsșTȚtț"),
    ('\u{327}', "CÇcçGĢgģKĶkķLĻlļNŅnņRŖrŗSŞsşTŢtţEȨeȩDḐdḑHḨhḩ"),
    ('\u{328}', "AĄaąEĘeęIĮiįUŲuųOǪoǫ"),
    ('\u{32d}', "DḒdḓEḘeḙLḼlḽNṊnṋTṰtṱUṶuṷ"),
    ('\u{32e}', "HḪhḫ"),
    ('\u{330}', "EḚeḛIḬiḭUṴuṵ"),
    ('\u{331}', "BḆbḇDḎdḏKḴkḵLḺlḻNṈnṉRṞrṟTṮtṯZẔzẕhẖ"),
];
/// A form that stands for plainer characters: the form, then what it stands for.
const PLAIN: &str = "\u{a0} |¨ \u{308}|ªa|¯ \u{304}|²2|³3|´ \u{301}|µμ|¸ \u{327}|¹1|ºo|¼1⁄4|½1⁄2|¾3⁄4|ĲIJ|ĳij|ĿL·|ŀl·|ŉʼn|ſs|ǄDŽ|ǅDž|ǆdž|ǇLJ|ǈLj|ǉlj|ǊNJ|ǋNj|ǌnj|ǱDZ|ǲDz|ǳdz|\u{2002} |\u{2003} |\u{2004} |\u{2005} |\u{2006} |\u{2007} |\u{2008} |\u{2009} |\u{200a} |‑‐|‗ \u{333}|․.|‥..|…...|\u{202f} |″′′|‴′′′|‶‵‵|‷‵‵‵|‼!!|‾ \u{305}|⁇??|⁈?!|⁉!?|⁗′′′′|\u{205f} |⁰0|ⁱi|⁴4|⁵5|⁶6|⁷7|⁸8|⁹9|⁺+|⁻−|⁼=|⁽(|⁾)|ⁿn|₀0|₁1|₂2|₃3|₄4|₅5|₆6|₇7|₈8|₉9|₊+|₋−|₌=|₍(|₎)|ₐa|ₑe|ₒo|ₓx|ₔə|ₕh|ₖk|ₗl|ₘm|ₙn|ₚp|ₛs|ₜt|₨Rs|℀a/c|℁a/s|ℂC|℃°C|℅c/o|℆c/u|ℇƐ|℉°F|ℊg|ℋH|ℌH|ℍH|ℎh|ℏħ|ℐI|ℑI|ℒL|ℓl|ℕN|№No|ℙP|ℚQ|ℛR|ℜR|ℝR|℠SM|℡TEL|™TM|ℤZ|ℨZ|ℬB|ℭC|ℯe|ℰE|ℱF|ℳM|ℴo|ℵא|ℶב|ℷג|ℸד|ℹi|℻FAX|ℼπ|ℽγ|ℾΓ|ℿΠ|⅀∑|ⅅD|ⅆd|ⅇe|ⅈi|ⅉj|⅐1⁄7|⅑1⁄9|⅒1⁄10|⅓1⁄3|⅔2⁄3|⅕1⁄5|⅖2⁄5|⅗3⁄5|⅘4⁄5|⅙1⁄6|⅚5⁄6|⅛1⁄8|⅜3⁄8|⅝5⁄8|⅞7⁄8|⅟1⁄|ⅠI|ⅡII|ⅢIII|ⅣIV|ⅤV|ⅥVI|ⅦVII|ⅧVIII|ⅨIX|ⅩX|ⅪXI|ⅫXII|ⅬL|ⅭC|ⅮD|ⅯM|ⅰi|ⅱii|ⅲiii|ⅳiv|ⅴv|ⅵvi|ⅶvii|ⅷviii|ⅸix|ⅹx|ⅺxi|ⅻxii|ⅼl|ⅽc|ⅾd|ⅿm|↉0⁄3|ﬀff|ﬁfi|ﬂfl|ﬃffi|ﬄffl|ﬅst|ﬆst|\u{3000} ";

/// Marks below a letter are ordered before those above it.
fn order(mark: char) -> u8 { match mark { '\u{327}' | '\u{328}' => 202, '\u{31b}' => 216, '\u{323}'..='\u{326}' | '\u{32d}' | '\u{32e}' | '\u{330}' | '\u{331}' => 220, _ => 230 } }
fn mark(c: char) -> bool { JOINED.iter().any(|(m, _)| *m == c) }
fn join(base: char, mark: char) -> Option<char> {
    let mut l = JOINED.iter().find(|(m, _)| *m == mark)?.1.chars();
    while let (Some(b), Some(c)) = (l.next(), l.next()) { if b == base { return Some(c); } }
    None
}
fn apart(c: char, out: &mut Vec<char>) {
    if !c.is_ascii() {
        for (m, l) in JOINED {
            let mut l = l.chars();
            while let (Some(b), Some(x)) = (l.next(), l.next()) { if x == c { apart(b, out); out.push(*m); return; } }
        }
    }
    out.push(c);
}
pub(crate) fn fold(s: &str) -> String {
    if s.is_ascii() { return s.to_ascii_lowercase(); }
    let mut plain = Vec::new();
    for c in s.chars() {
        match c {
            '\u{ff01}'..='\u{ff5e}' => plain.extend(char::from_u32(c as u32 - 0xfee0)),
            _ => match PLAIN.split('|').find(|p| p.starts_with(c)).filter(|_| !c.is_ascii()) { Some(p) => for x in p.chars().skip(1) { apart(x, &mut plain); }, None => apart(c, &mut plain) },
        }
    }
    let mut out: Vec<char> = Vec::new();
    let mut i = 0;
    while i < plain.len() {
        let end = i + 1 + plain[i + 1..].iter().take_while(|c| mark(**c)).count();
        let mut marks = plain[i + 1..end].to_vec();
        marks.sort_by_key(|m| order(*m));
        let (mut base, mut left) = (plain[i], Vec::new());
        // A mark joins the letter unless one of the same kind stands between them.
        for m in marks { match join(base, m).filter(|_| left.last().is_none_or(|l| order(*l) < order(m))) { Some(c) => base = c, None => left.push(m) } }
        out.push(base);
        out.extend(left);
        i = end;
    }
    out.into_iter().collect::<String>().to_lowercase()
}

#[cfg(test)]
#[test] fn letters_fold_as_in_the_original() {
    for (from, to) in [("Ö", "ö"), ("O\u{308}", "ö"), ("ê\u{323}", "ệ"), ("E\u{302}\u{323}\u{301}", "ệ\u{301}"), ("ＡＢＣ\u{3000}９", "abc 9"), ("ﬁn ½ №™", "fin 1⁄2 notm"), ("Ångström", "ångström"), ("İ", "i\u{307}"), ("ΆΣ", "άς"), ("ЙЁ", "йё"), ("x\u{301}\u{301}", "x\u{301}\u{301}"), ("\u{301}a", "\u{301}a"), ("o\u{31b}\u{301}", "ớ"), ("a|b", "a|b"), ("ǆ Ǻ", "dž ǻ")] { assert_eq!(fold(from), to, "{from}"); }
}
