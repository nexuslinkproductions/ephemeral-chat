use hkdf::Hkdf;
use hmac::{Hmac, Mac};
use p256::elliptic_curve::group::GroupEncoding;
use p256::elliptic_curve::ops::Reduce;
use p256::elliptic_curve::sec1::{FromEncodedPoint, ToEncodedPoint};
use p256::elliptic_curve::PrimeField;
use p256::{EncodedPoint, ProjectivePoint, Scalar, U256};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;

type HmacSha256 = Hmac<Sha256>;

pub const SHORT_CODE_ALPHABET: &[u8] = b"23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
pub const SHORT_CODE_LEN: usize = 6;
const Z32: [u8; 32] = [0u8; 32];

/// Normalizes a 6-character human-entered room code (strips separators, uppercases, checks alphabet).
pub fn normalize_short_code(raw: &str) -> Result<String, &'static str> {
    let mut out = String::with_capacity(SHORT_CODE_LEN);
    for ch in raw.chars() {
        let up = ch.to_ascii_uppercase();
        if SHORT_CODE_ALPHABET.contains(&(up as u8)) {
            out.push(up);
        }
    }
    if out.len() != SHORT_CODE_LEN {
        return Err("Room code must be 6 characters from 2-9A-HJ-NP-Z");
    }
    Ok(out)
}

/// Generates a random 6-character short code like "K7M-2QD".
pub fn generate_short_code() -> String {
    let mut bytes = [0u8; SHORT_CODE_LEN];
    getrandom::fill(&mut bytes).expect("OS CSPRNG unavailable");
    let mut raw = String::with_capacity(SHORT_CODE_LEN + 1);
    for (i, b) in bytes.iter().enumerate() {
        if i == 3 {
            raw.push('-');
        }
        let idx = (*b as usize) % SHORT_CODE_ALPHABET.len();
        raw.push(SHORT_CODE_ALPHABET[idx] as char);
    }
    raw
}

/// Matches browser core.mjs slot derivation: SHA-256("eph-v3-slot|" + clean).
pub fn derive_slot_from_code(raw_code: &str) -> Result<String, &'static str> {
    let clean = normalize_short_code(raw_code)?;
    let mut h = Sha256::new();
    h.update(b"eph-v3-slot|");
    h.update(clean.as_bytes());
    Ok(hex::encode(h.finalize()))
}

/// Deterministic try-and-increment hash-to-curve on P-256 (even Y compressed point).
/// Guarantees M and N have unknown discrete log wrt generator G.
fn hash_to_p256(seed: &[u8]) -> ProjectivePoint {
    for ctr in 0u32..1000 {
        let mut h = Sha256::new();
        h.update(seed);
        h.update(ctr.to_be_bytes());
        let digest = h.finalize();
        let mut compressed = [0u8; 33];
        compressed[0] = 0x02;
        compressed[1..33].copy_from_slice(&digest);
        if let Ok(ep) = EncodedPoint::from_bytes(compressed) {
            if let Some(pt) = Option::<ProjectivePoint>::from(ProjectivePoint::from_encoded_point(&ep)) {
                if pt != ProjectivePoint::IDENTITY {
                    return pt;
                }
            }
        }
    }
    panic!("hash_to_p256 failed to find curve point")
}

pub fn generator_m() -> ProjectivePoint {
    hash_to_p256(b"eph-v4-spake2p-M-p256|")
}

pub fn generator_n() -> ProjectivePoint {
    hash_to_p256(b"eph-v4-spake2p-N-p256|")
}

fn hash_to_nonzero_scalar(label: &[u8], code_clean: &str, context: &str) -> Scalar {
    let mut h = Sha256::new();
    h.update(label);
    h.update(code_clean.as_bytes());
    h.update(b"|");
    h.update(context.as_bytes());
    let digest = h.finalize();
    let s = <Scalar as Reduce<U256>>::reduce_bytes(&digest);
    if s == Scalar::ZERO {
        Scalar::ONE
    } else {
        s
    }
}

fn derive_w0_w1(code_clean: &str, context: &str) -> (Scalar, Scalar) {
    let w0 = hash_to_nonzero_scalar(b"eph-v4-spake2p-w0|", code_clean, context);
    let w1 = hash_to_nonzero_scalar(b"eph-v4-spake2p-w1|", code_clean, context);
    (w0, w1)
}

fn random_scalar() -> Scalar {
    loop {
        let mut bytes = [0u8; 32];
        getrandom::fill(&mut bytes).expect("OS CSPRNG unavailable");
        let s = <Scalar as Reduce<U256>>::reduce_bytes(&bytes.into());
        if s != Scalar::ZERO {
            return s;
        }
    }
}

fn push_lp(buf: &mut Vec<u8>, slice: &[u8]) {
    buf.extend_from_slice(&(slice.len() as u64).to_le_bytes());
    buf.extend_from_slice(slice);
}

fn encode_point(pt: &ProjectivePoint) -> Vec<u8> {
    pt.to_encoded_point(true).as_bytes().to_vec()
}

fn decode_point(bytes: &[u8]) -> Result<ProjectivePoint, &'static str> {
    let ep = EncodedPoint::from_bytes(bytes).map_err(|_| "invalid curve point encoding")?;
    let pt = Option::<ProjectivePoint>::from(ProjectivePoint::from_encoded_point(&ep))
        .ok_or("point not on P-256")?;
    if pt == ProjectivePoint::IDENTITY {
        return Err("identity point forbidden");
    }
    Ok(pt)
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SpakeKeys {
    pub confirm_a: [u8; 32],
    pub confirm_b: [u8; 32],
    pub session_key: [u8; 32],
    pub sas_hex: String,
}

impl Drop for SpakeKeys {
    fn drop(&mut self) {
        for b in &mut self.confirm_a {
            *b = 0;
        }
        for b in &mut self.confirm_b {
            *b = 0;
        }
        for b in &mut self.session_key {
            *b = 0;
        }
    }
}

fn derive_transcript_keys(
    context: &str,
    p_a: &[u8],
    p_b: &[u8],
    z: &ProjectivePoint,
    v: &ProjectivePoint,
    w0: &Scalar,
) -> SpakeKeys {
    let mut tt = Vec::with_capacity(256);
    push_lp(&mut tt, context.as_bytes());
    push_lp(&mut tt, p_a);
    push_lp(&mut tt, p_b);
    push_lp(&mut tt, &encode_point(z));
    push_lp(&mut tt, &encode_point(v));
    push_lp(&mut tt, &w0.to_repr());

    let mut h = Sha256::new();
    h.update(b"eph-v4-spake2p-kmain|");
    h.update(&tt);
    let k_main = h.finalize();

    let hk = Hkdf::<Sha256>::new(Some(&Z32), &k_main);
    let mut okm = [0u8; 96];
    hk.expand(b"eph-v4-spake2p-keys", &mut okm)
        .expect("96 bytes fits HKDF-SHA256");

    let mut mac_a =
        HmacSha256::new_from_slice(&okm[0..32]).expect("HMAC-SHA256 accepts 32-byte key");
    mac_a.update(&tt);
    let confirm_a: [u8; 32] = mac_a.finalize().into_bytes().into();

    let mut mac_b =
        HmacSha256::new_from_slice(&okm[32..64]).expect("HMAC-SHA256 accepts 32-byte key");
    mac_b.update(&tt);
    let confirm_b: [u8; 32] = mac_b.finalize().into_bytes().into();

    let mut session_key = [0u8; 32];
    session_key.copy_from_slice(&okm[64..96]);
    for b in &mut okm {
        *b = 0;
    }

    let mut sas_h = Sha256::new();
    sas_h.update(b"eph-v4-spake2p-sas|");
    sas_h.update(&tt);
    let sas_hex = hex::encode(&sas_h.finalize()[0..16]);

    SpakeKeys {
        confirm_a,
        confirm_b,
        session_key,
        sas_hex,
    }
}

/// Initiator (Prover / Joining peer) side of SPAKE2+ over P-256.
pub struct Spake2pProver {
    context: String,
    w0: Scalar,
    l_point: ProjectivePoint,
    x: Scalar,
    pub share_a: Vec<u8>,
}

impl Spake2pProver {
    pub fn start(raw_code: &str, context: &str) -> Result<Self, &'static str> {
        let clean = normalize_short_code(raw_code)?;
        let (w0, w1) = derive_w0_w1(&clean, context);
        let x = random_scalar();
        let m = generator_m();
        let p_a = ProjectivePoint::GENERATOR * x + m * w0;
        let l_point = ProjectivePoint::GENERATOR * w1;
        Ok(Self {
            context: context.to_string(),
            w0,
            l_point,
            x,
            share_a: encode_point(&p_a),
        })
    }

    pub fn finish(&self, share_b: &[u8]) -> Result<SpakeKeys, &'static str> {
        let p_b = decode_point(share_b)?;
        let n = generator_n();
        let unblinded_b = p_b - n * self.w0;
        let z = unblinded_b * self.x;
        let v = self.l_point * self.x;
        Ok(derive_transcript_keys(
            &self.context,
            &self.share_a,
            share_b,
            &z,
            &v,
            &self.w0,
        ))
    }

    pub fn verify_peer_confirm(keys: &SpakeKeys, peer_confirm_b: &[u8]) -> bool {
        keys.confirm_b.as_slice().ct_eq(peer_confirm_b).into()
    }
}

/// Verifier (Host) side of SPAKE2+ over P-256.
pub struct Spake2pVerifier {
    context: String,
    w0: Scalar,
    w1: Scalar,
    y: Scalar,
    pub share_b: Vec<u8>,
}

impl Spake2pVerifier {
    pub fn new(raw_code: &str, context: &str) -> Result<Self, &'static str> {
        let clean = normalize_short_code(raw_code)?;
        let (w0, w1) = derive_w0_w1(&clean, context);
        let y = random_scalar();
        let n = generator_n();
        let p_b = ProjectivePoint::GENERATOR * y + n * w0;
        Ok(Self {
            context: context.to_string(),
            w0,
            w1,
            y,
            share_b: encode_point(&p_b),
        })
    }

    pub fn finish(&self, share_a: &[u8]) -> Result<SpakeKeys, &'static str> {
        let p_a = decode_point(share_a)?;
        let m = generator_m();
        let unblinded_a = p_a - m * self.w0;
        let z = unblinded_a * self.y;
        let v = unblinded_a * self.w1;
        Ok(derive_transcript_keys(
            &self.context,
            share_a,
            &self.share_b,
            &z,
            &v,
            &self.w0,
        ))
    }

    pub fn verify_peer_confirm(keys: &SpakeKeys, peer_confirm_a: &[u8]) -> bool {
        keys.confirm_a.as_slice().ct_eq(peer_confirm_a).into()
    }
}

/// Verifies that GroupEncoding trait is linked cleanly without warnings.
pub fn point_size_bytes() -> usize {
    ProjectivePoint::GENERATOR.to_bytes().len()
}
